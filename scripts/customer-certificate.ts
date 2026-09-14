// Original code-native specimen inspired by the public Quick Net certificate's
// information layout. No government marks, real signatures or QR data copied.
export function customerCertificate(
  company: string,
  licence: string,
  score: string,
) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Al Noor — watermarked assessment specimen</title>
  <style>
  @page { size:A4; margin:0 } *{box-sizing:border-box} body{margin:0;font-family:Arial,sans-serif;color:#4d5358;background:white;zoom:.90}
  .sheet{position:relative;margin:24px;padding:32px 42px 24px;background:#eaeae3;min-height:1060px;overflow:hidden}
  .content{position:relative;z-index:1} .brand{float:right;font-size:16px;color:#087e77;font-weight:bold;line-height:1.5;text-align:right}
  h1{font-size:36px;line-height:1.05;border-left:1px solid;padding-left:8px;margin:8px 0 24px;max-width:490px;letter-spacing:-1px}
  .meta{line-height:1.5;font-size:13px}.company{text-align:center;color:#161c21;font-size:25px;margin:32px 0 14px}.score{text-align:center}.score strong{display:inline-block;border:2px solid #50565b;font-size:42px;padding:4px 14px}.score small{display:block;letter-spacing:1.5px;font-size:10px;margin:8px}
  .grid{display:grid;grid-template-columns:1.4fr 1fr;gap:26px;margin-top:32px;font-size:13px;line-height:1.65}h3{font-size:13px;margin:0 0 6px}.verification{border:1px dashed #8c938f;padding:18px;text-align:center;align-self:center;background:#ffffff55}.verification strong{display:block;color:#95592d;letter-spacing:2px;margin-bottom:8px}
  .watermark{position:absolute;z-index:2;top:475px;left:5%;width:90%;transform:rotate(-27deg);font-size:71px;font-weight:900;line-height:1.15;text-align:center;color:rgba(145,65,40,.22);pointer-events:none}
  .note{margin-top:28px;padding:12px;border-top:1px solid #939997;border-bottom:1px solid #939997;font-size:12px;line-height:1.5}
  .signatures{display:grid;grid-template-columns:1fr 1fr;gap:38px;border-top:1px solid #939997;margin-top:35px;padding-top:16px;font-size:12px;line-height:1.5}.signatures p{margin:12px 0}.unsigned{font-size:10px;font-weight:bold;color:#95592d}
  footer{margin-top:30px;font-size:10px;line-height:1.5;text-align:center}.ribbon{margin-top:20px;padding:10px;text-align:center;border:2px solid #95592d;color:#7b4526;font-size:13px;font-weight:bold;letter-spacing:2px}
  </style><div class="sheet"><div class="watermark">DEMO<br>NOT VALID</div><div class="content">
  <div class="brand">QeemahFlow<br><span style="font-size:10px">ASSESSMENT SPECIMEN</span></div>
  <h1>IN-COUNTRY VALUE<br>CERTIFICATE</h1>
  <div class="meta">Specimen reference: <b>DEMO-AL-NOOR-FY2025</b><br>Prepared: <b>10.09.2026</b><br>Validity: <b>Not valid — illustrative assessment only</b></div>
  <h2 class="company">${company}</h2><div class="score"><strong>${score}%</strong><small>ESTIMATED ICV SCORE · NOT CERTIFIED</small></div>
  <div class="grid"><div><h3>Company General Information</h3>Licence reference: <b>${licence}</b><br>Company Type: <b>SME in UAE</b><br>Financial Year End Date: <b>31.12.2025</b><br>Company Based In: <b>Within UAE · Abu Dhabi</b><br>Company Business: <b>SERVICE PROVIDER</b><br><br><h3>For Cases of Re-Certification</h3>Re-certification reference: <b>Not applicable</b></div>
  <div class="verification"><strong>DEMO</strong>No official verification code<br>No QR code or government seal<br>Not registered with MoIAT</div></div>
  <div class="note">Workbook basis: September 2025 supplier workbook. The example score matches the workbook for the supplied fictional inputs. Practitioner review remains required. This specimen is not a statement of compliance with ICV Agreed Upon Procedures.</div>
  <div class="signatures"><div><h3>Company review representative</h3>On behalf of the example supplier<p><b>Name:</b><br>Layla Saeed<br><b>Designation:</b><br>Authorised signatory</p><span class="unsigned">ILLUSTRATIVE ROLE — NO LEGAL SIGNATURE</span></div><div><h3>Assessment review representative</h3>On behalf of the fictional review workspace<p><b>Name:</b><br>Yousef Ali<br><b>Designation:</b><br>CB reviewer<br><b>Company:</b><br>Horizon Assurance (fictional)</p><span class="unsigned">NO OFFICIAL CERTIFICATION OR ENDORSEMENT</span></div></div>
  <div class="ribbon">DEMO — NOT VALID FOR PROCUREMENT</div><footer>Fictional company records · Estimated score · Simulated assessment<br>Layout reference: public Quick Net Computers ICV certificate. No real certificate identifiers, signatures, government marks or verification data reproduced.</footer>
  </div></div></html>`;
}
