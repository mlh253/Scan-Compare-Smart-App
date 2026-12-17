// Run from the repository root with Node, Playwright, Chromium and pdftotext.
// All clinical data and host responses are synthetic. No OAuth or upload goes to a live service.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");

const root = "https://portal.test/";
let person = "fixture", mode = "normal", upload = "", calls = 0;
const errors = [];
const day = "2024-05-05T23:30:00-05:00";
const code = value => ({coding:[{system:"http://loinc.org",code:value}]});

// Build synthetic readings without putting example data in the application.
function obs(id, test, value, date = day, unit = "mg/dL") {
  return {resourceType:"Observation",id,subject:{reference:"Patient/" + person},
    status:"final",code:code(test),effectiveDateTime:date,
    valueQuantity:value == null ? undefined : {value,unit}};
}

function fixture(second) {
  const a = obs("a","18262-6",81.34567);
  if (second) return [a,...(mode === "trend" ? [obs("old","18262-6",427.12,"2020-02-01")] : []),obs("b","18262-6",55,"2024-01-03"),
    obs("c","18262-6",0,"2024-02-05"), obs("d","18262-6",333.49,day,"mmol/L"),
    obs("e","13457-7",876.54),obs("f","2085-9",48),obs("g","2085-9",null,"2024-02-05"),
    obs("h","2085-9",51,"2024-01-03"),
    {...obs("i","85354-9"),component:[obs("x","8480-6",121,day,"mmHg"),obs("y","8462-4",79,day,"mmHg")]},
    obs("j","8480-6",112,day,"mmHg"),obs("k","8462-4",75,"2024-04-04","mmHg"),
    {...obs("l","72166-2"),effectiveDateTime:undefined,valueString:"Never"},
    {...obs("m","8302-2",183,day,"cm"),effectiveDateTime:undefined,issued:day,status:"preliminary"},
    {...obs("n","18262-6",999),status:"cancelled"},
    {...obs("o","18262-6",999),status:"entered-in-error"},
    {...obs("p","18262-6",999),subject:{reference:"Patient/unrelated"}}];
  return [a,obs("repeat","18262-6",82.9),{...obs("method","18262-6",34),method:{text:"Alternate method"}},
    {...obs("partial","2345-7",null,"2024-03"),valueQuantity:{value:2,comparator:"<"}}];
}

// Use real fhirclient pagination, replacing only authorization and HTTP outcomes.
async function open(browser, recipient = false, width = 1320) {
  const p = await browser.newPage({viewport:{width,height:940}});
  p.setDefaultTimeout(5000);
  p.on("pageerror",e => errors.push(e.name));
  await p.route("**/*",async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.hostname === "cdn.jsdelivr.net") {
      if (!process.env.CDN_DIR) return route.continue();
      return route.fulfill({path:process.env.CDN_DIR + (u.pathname.includes("qrcode")?"/qr.js":"/fhir.js"),
        headers:{"Access-Control-Allow-Origin":"*"},contentType:"application/javascript"});
    }
    if (u.hostname === "api.vaxx.link") {
      calls++;
      const headers = {"Access-Control-Allow-Origin":"*"};
      if (mode === "hostDown") return route.fulfill({status:503,headers});
      if (u.pathname === "/api/shl") {
        assert.equal(req.postData(),"{}");
        return route.fulfill({headers,json:{id:"t".repeat(43),managementToken:randomUUID()}});
      }
      if (u.pathname.endsWith("/file")) {
        upload = req.postData();
        assert(!upload.includes("Patient") && !upload.includes("visit") && upload.split(".").length === 5);
        return route.fulfill({headers,json:{}});
      }
      if (mode === "linkedFile") {
        if (req.method() === "GET") return route.fulfill({headers,body:upload});
        return route.fulfill({headers,json:{files:[{contentType:"application/fhir+json",location:u.href+"/file/test"}]}});
      }
      return route.fulfill({headers,json:{files:[{contentType:"application/fhir+json",embedded:upload}]}});
    }
    if (u.origin !== root.slice(0,-1)) return route.abort();
    if (u.pathname === "/index.html" || u.pathname === "/") {
      let html = fs.readFileSync("index.html","utf8");
      if (!recipient) html = html.replace("      loadRecord();",
        `FHIR.oauth2.ready=async()=>FHIR.client({serverUrl:location.origin+"/fhir",tokenResponse:{patient:"${person}"}});loadRecord();`);
      return route.fulfill({body:html,contentType:"text/html"});
    }
    if (recipient || req.method() !== "GET") { errors.push("Unexpected clinical request"); return route.abort(); }
    if (u.pathname === "/fhir/Patient/"+person)
      return route.fulfill({json:{resourceType:"Patient",name:[{family:person}],id:person,birthDate:"1988-06-10",gender:"female"}});
    assert.equal(u.pathname,"/fhir/Observation");
    const second = u.searchParams.has("page");
    if (!second) assert.equal(u.searchParams.get("patient"),person);
    if (mode === "error") return route.fulfill({status:403});
    const rows = mode === "empty" ? [] : mode === "invalid" ? [{...obs("none","a"),status:"cancelled"}] : fixture(second);
    return route.fulfill({json:{resourceType:"Bundle",type:"searchset",entry:rows.map(resource=>({resource})),
      link:second || !["normal","trend"].includes(mode) ? [] : [{relation:"next",url:root+"fhir/Observation?page=2"}]}});
  });
  return p;
}

// Follow a trend across filters, two selection views and a new recipient browser.
async function checkTrends(browser) {
  mode = "trend";
  person = "trend-patient";
  const p = await open(browser);
  const click = name => p.getByRole("button",{name,exact:true}).first().click();
  const bulk = (section,action) => p.locator('.bulk[role="group"]').and(
    p.getByRole("group",{name:section,exact:true})).getByRole("button",{name:action}).click();
  const counts = () => p.evaluate(()=>[chosen.size,included.size]);
  await p.goto(root);
  await p.waitForSelector(".graph");
  assert.equal(await p.locator(".dot").count(),5);
  assert.equal(await p.locator("thead th").count(),5);
  assert(await p.evaluate(()=>document.querySelector("#test-picker").getBoundingClientRect().bottom <
    document.querySelector(".graph").getBoundingClientRect().top));
  await click("Choose dates (3)");
  await p.locator("dialog input").first().uncheck();
  await click("Apply dates");
  await click("Ask about this trend");
  const context = await p.innerText("dialog");
  assert(context.includes("55 mg/dL") && context.includes("0 mg/dL"));
  assert(!context.includes("81.34567") && !context.includes("427.12"));
  await p.fill("#draft","Explain these changes");
  await click("Save question");
  await click("Choose dates (2)");
  await p.locator("dialog input").first().check();
  await click("Apply dates");
  await p.selectOption("#test-picker",{index:0});
  await p.locator("#nav button").nth(1).click();
  assert(!(await p.innerText("#screen")).includes("81.34567"));
  await click("View trend");
  assert.equal(await p.locator(".selected .reading").count(),2);
  await click("Visit summary");
  assert.deepEqual(await counts(),[0,0]);
  await bulk("Whole summary","Select all");
  const all = await counts();
  assert.equal(all[0],await p.evaluate(()=>historyRows.length));
  assert.equal(all[1],1);
  await click("Preview provider view →");
  assert(await p.evaluate(()=>[...document.querySelectorAll("#report table")].every(t => t.rows[0].cells.length <= 4)));
  assert.equal(await p.locator("#report .dark .graph .dot").count(),2);
  assert.equal(await p.locator('#report > .card:not(.dark) .graph[aria-label^="LDL (direct) · mg/dL"] .dot').count(),5);
  const older = p.locator("#report .reading").filter({hasText:"427.12"}).first();
  assert(!await older.isVisible());
  const moreDates = p.locator("#report").getByRole("button",{name:/Show more dates/}).first();
  await moreDates.click();
  assert(await older.isVisible());
  await click("Show fewer dates");
  assert(!await older.isVisible());
  const printed = execFileSync("pdftotext",["-","-"],{input:await p.pdf({format:"A4"})}).toString();
  assert(printed.includes("427.12") && !printed.includes("Show more"));
  await click("← Edit selection");
  await bulk("All results","Clear all");
  assert.deepEqual(await counts(),[0,1]);
  await bulk("All results","Select all");
  await bulk("Vital signs","Clear all");
  assert.deepEqual(await counts(),[all[0]-4,1]);
  await bulk("Patient questions","Clear all");
  assert.deepEqual(await counts(),[all[0]-4,0]);
  await click("By date");
  assert.deepEqual(await counts(),[all[0]-4,0]);
  assert.equal(await p.locator("legend:visible").count(),3);
  await p.getByRole("button",{name:/Show more dates/}).first().click();
  assert(await p.locator("legend:visible").count()>3);
  await click("Show fewer dates");
  assert.deepEqual(await counts(),[all[0]-4,0]);
  const newest = await p.locator("legend").first().innerText();
  assert.equal(newest,"May 5, 2024");
  await bulk(newest,"Clear all");
  const remaining = await counts();
  assert(remaining[0] > 0 && remaining[0] < all[0]-4);
  await click("By test");
  assert.deepEqual(await counts(),remaining);
  await bulk("Whole summary","Clear all");
  assert.deepEqual(await counts(),[0,0]);
  await bulk("Patient questions","Select all");
  await click("Share words only");
  await click("Preview provider view →");
  assert.equal(await p.locator("#report .graph").count(),0);
  assert.equal(await p.evaluate(()=>reviewed.entry.length),2);
  assert(!await p.evaluate(()=>JSON.stringify(reviewed).includes("data:image/png")));
  assert(!(await p.innerText("#report")).includes("LDL"));
  await click("← Edit selection");
  await click("Include linked readings");
  await click("Preview provider view →");
  assert.deepEqual(await counts(),[2,1]);
  assert.equal(await p.locator("#report .dot").count(),2);
  assert.equal(await p.locator("#report .dark .graph .dot").count(),2);
  assert.equal(await p.locator("#report .dark > .stack:not(.question-graph) > small").count(),0);
  assert.equal(await p.locator("#report .reading").count(),2);
  assert.equal(await p.locator("#report .dot[role=button]").count(),0);
  const serialized = await p.evaluate(()=>JSON.stringify(reviewed));
  const chart = await p.evaluate(async () => {
    const section = reviewed.entry[0].resource.section.find(s => s.title.includes("question"));
    const img = new DOMParser().parseFromString(section.text.div,"application/xhtml+xml").querySelector("img");
    const decoded = new Image();
    decoded.src = img.getAttribute("src");
    await decoded.decode();
    return [decoded.naturalWidth, decoded.naturalHeight, img.getAttribute("alt")];
  });
  assert.deepEqual(chart.slice(0,2),[1320,520]);
  assert(chart[2].includes("55 mg/dL") && chart[2].includes("0 mg/dL"),chart[2]);
  assert(!serialized.includes("427.12") && !serialized.includes("81.34567"));
  await p.check("#confirm");
  await click("Create QR code");
  await p.waitForSelector("#viewer");
  const recipient = await open(browser,true,390);
  await recipient.goto(await p.getAttribute("#viewer","href"));
  await recipient.waitForSelector("#report .dark .question-graph .graph");
  assert.equal(await recipient.innerText("#report"),await p.innerText("#report"));
  assert.equal(await recipient.locator(".dot").count(),2);
  assert.equal(await recipient.locator("#report button").count(),0);
  await click("← Edit selection");
  await p.locator("#nav button").nth(1).click();
  await click("Edit");
  await p.getByLabel("Attach selected trend").uncheck();
  await click("Save question");
  assert.equal(await p.locator("#screen").getByText("General question").count(),1);
  await p.close();
  await recipient.close();
}

// Exercise the buttons, chart, exact links, selection, PDF and recipient without login.
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:["--no-sandbox"]});
  try {
    const p = await open(browser);
    const go = name => p.getByRole("button",{name,exact:true}).first().click();
    const nav = i => p.locator("#nav button").nth(i).click();
    const snap = async name => {if (process.env.PREVIEW) await p.screenshot({path:"/tmp/"+name+".png"});};
    await p.goto(root);
    await p.waitForSelector(".graph");
    assert.equal(await p.locator(".dot").count(),4);
    assert.equal(await p.locator(".selected .reading").count(),4);
    assert.equal(await p.locator("tbody tr").count(),6);
    assert(!(await p.innerText("body")).includes("999"));
    assert((await p.innerText("body")).includes("0 mg/dL"));
    assert.equal(await p.locator(".selected").getByText(/Reading 2/).count(),1);
    await p.locator("tbody tr").filter({hasText:"HDL"}).locator("th button").first().click();
    assert.equal(await p.locator(".graph line").count(),0);
    assert.equal(await p.locator("tbody tr:visible").count(),3);
    await go("Show more results (3)");
    await p.locator("tbody tr").filter({hasText:"81.34567"}).locator("th button").click();
    await p.locator(".dot").nth(2).press("Enter");
    await p.waitForSelector("dialog[open]");
    await p.fill("#draft","Discuss <direct> at visit & confirm");
    await p.locator("dialog input").check();
    await go("Save question");
    await snap("compare");
    await go("Choose dates (3)");
    await p.keyboard.press("Escape");
    assert(await p.evaluate(()=>document.activeElement.textContent.includes("Choose dates")));
    await go("Choose dates (3)");
    await p.locator("dialog input").first().uncheck();
    await go("Apply dates");
    assert.equal(await p.locator(".selected .reading").count(),2);
    await go("+ General question");
    await p.fill("#draft","PRIVATE-DRAFT");
    await go("Save question");
    await nav(1);
    await go("Edit");
    await p.fill("#draft","Discuss <direct> at visit & confirm again");
    await go("Save question");
    await go("Remove priority");
    await go("Mark as priority");
    await snap("questions");
    await go("View result");
    assert.equal(await p.locator(".selected .pill").count(),1);
    await nav(2);
    await p.locator("label").filter({hasText:"Discuss"}).locator("input").check();
    assert(await p.getByText("Preview provider view →").isDisabled());
    await go("Share words only");
    await go("Preview provider view →");
    assert(!(await p.evaluate(()=>JSON.stringify(reviewed))).includes("18262-6"));
    await go("← Edit selection");
    await go("Include this reading");
    const excluded = p.locator("fieldset label").filter({hasText:"LDL (calculated)"});
    await excluded.locator("input").check();
    const unwanted = p.locator("fieldset label").filter({hasText:"876.54"}).locator("input");
    await unwanted.check();
    await unwanted.uncheck();
    await snap("summary");
    await go("Preview provider view →");
    const verify = text => {
      for (const excluded of ["PRIVATE-DRAFT","876.54","82.9","333.49","1988-06-10","13457-7","Alternate method","female"])
        assert(!text.includes(excluded),"Excluded field present");
      assert(text.includes("Discuss"));
    };
    assert.equal(await p.locator("#report .graph").count(),0);
    const serialized = await p.evaluate(()=>JSON.stringify(reviewed));
    verify(serialized);
    assert(!serialized.includes("data:image/png"));
    assert(serialized.includes("81.34567"));
    verify(await p.innerText("#report"));
    const pdf = await p.pdf({format:"A4"});
    verify(execFileSync("pdftotext",["-","-"],{input:pdf}).toString());
    assert.equal(calls,0);
    await p.check("#confirm");
    await go("Create QR code");
    await p.waitForSelector("#qr svg");
    const link = await p.getAttribute("#viewer","href");
    assert(!link.includes("Discuss") && link.split("#")[0] === root + "index.html?shared=1");
    if (process.env.JSQR) {
      // Independently decode the locally drawn QR without sending the link to a scanner service.
      const qr = await p.locator("#qr").screenshot();
      const scanner = await browser.newPage();
      await scanner.setContent('<img alt="" src="data:image/png;base64,'+qr.toString("base64")+'">');
      await scanner.addScriptTag({path:process.env.JSQR});
      const decoded = await scanner.evaluate(() => {
        const img = document.images[0], canvas = document.createElement("canvas");
        const w = canvas.width = img.naturalWidth, h = canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img,0,0);
        return jsQR(ctx.getImageData(0,0,w,h).data,w,h)?.data;
      });
      assert(decoded === link, "QR did not round-trip");
      await scanner.close();
    }
    const fresh = await open(browser,true,320);
    mode = "linkedFile";
    await fresh.goto(link);
    await fresh.waitForSelector("#report h1");
    assert.equal(await fresh.innerText("#report"),await p.innerText("#report"));
    verify(await fresh.innerText("body"));
    assert(!await fresh.isVisible("#nav") && !await fresh.isVisible("#sharing"));
    assert(await fresh.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await fresh.setViewportSize({width:1320,height:940});
    if(process.env.PREVIEW) await fresh.screenshot({path:"/tmp/provider.png"});
    const before = calls;
    const invalid = await open(browser,true);
    await invalid.goto(root+"index.html?shared=1#shlink:/invalid");
    await invalid.waitForSelector("#retry");
    const payload = JSON.parse(Buffer.from(link.split("shlink:/")[1],"base64url").toString());
    payload.exp = 1;
    await invalid.goto(root+"index.html?shared=expired#shlink:/"+Buffer.from(JSON.stringify(payload)).toString("base64url"));
    await invalid.waitForSelector("#retry");
    assert((await invalid.innerText("body")).includes("expired"));
    assert.equal(calls,before);
    await go("← Edit selection");
    assert(!await p.isVisible("#qr") && !await p.getAttribute("#viewer","href"));
    mode = "hostDown";
    await go("Preview provider view →");
    await p.check("#confirm");
    await go("Create QR code");
    await p.waitForFunction(()=>!document.getElementById("create").disabled);
    assert(await p.isVisible("#print") && !await p.isVisible("#shared"));
    mode = "normal";
    await go("← Edit selection");
    await p.setViewportSize({width:320,height:800});
    for (const i of [2,1,0]) {
      await nav(i);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await go("Vital signs");
    assert((await p.innerText("body")).includes("Systolic"));
    await nav(2);
    await p.locator("label").filter({hasText:"Discuss"}).locator("input").uncheck();
    await p.getByRole("button",{name:/Show more results/}).first().click();
    await p.locator("fieldset label").filter({hasText:"LDL (direct) · mg/dL"}).first().locator("input").uncheck();
    await p.locator("label").filter({hasText:"Systolic blood pressure · panel"}).locator("input").check();
    await p.locator("label").filter({hasText:"121 mmHg"}).locator("input").check();
    await go("Preview provider view →");
    const bp = await p.evaluate(()=>JSON.stringify(reviewed));
    assert(bp.includes("8480-6") && !bp.includes("8462-4") && !bp.includes("18262-6"));
    await nav(0);
    await go("Body measurements");
    assert((await p.innerText("body")).includes("Issued") && (await p.innerText("body")).includes("preliminary"));
    await go("Other health information");
    assert((await p.innerText("body")).includes("Never"));
    await nav(1);
    await go("Remove");
    await p.locator("dialog button").last().click();
    assert.equal(await p.innerText("#count"),"1");
    person="another";
    await p.reload();
    await p.waitForSelector(".graph");
    assert.equal(await p.innerText("#count"),"0");
    await go("+ General question");
    await p.fill("#draft","Temporary");
    await go("Save question");
    await go("Sign out");
    await p.locator("dialog button").last().click();
    await p.waitForURL(root);
    await p.waitForSelector("#nav");
    assert.equal(await p.innerText("#count"),"0");
    for (const [state,expected] of [["empty","no matching"],["error","couldn’t load"],["invalid","No usable"]]) {
      mode=state;
      await p.goto(root+"index.html");
      await p.waitForSelector("#nav");
      assert((await p.innerText("#screen")).includes(expected));
      assert((await p.innerText("#identity")).includes(person));
    }
    await checkTrends(browser);
    assert.deepEqual(errors,[]);
    console.log("CareCompare synthetic browser checks passed");
  } finally { await browser.close(); }
})().catch(e=>{console.error("Browser check failed", e.name, e.stack.match(/carecompare\.test\.cjs:\d+/)?.[0]);process.exitCode=1;});
