const escape = value => String(value || '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const image = (asset, className) => /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(asset?.data || '')
  ? '<img class="'+className+'" alt="" src="'+asset.data+'">' : '';

export function printCover(title, data, english) {
  const {width,height,spine,bleed} = data;
  const pageWidth = width*2+spine+bleed*2;
  const pageHeight = height+bleed*2;
  const heading = escape(title);
  const text = value => escape(value).replace(/\n/g,'<br>');
  const front = image(data.front,'front-art');
  const line = english ? 'Print / Save as PDF' : 'Yazdır / PDF olarak kaydet';
  return `<!doctype html><html lang="${english?'en':'tr'}"><meta charset="utf-8"><title>${heading}</title>
<style>
@page{size:${pageWidth}mm ${pageHeight}mm;margin:0}
*{box-sizing:border-box}body{margin:0;background:#e6e6e6;font:14px system-ui,sans-serif}
header{padding:12px;text-align:center}header button{font:inherit;padding:6px 12px}
main{width:${pageWidth}mm;height:${pageHeight}mm;display:grid;grid-template-columns:${width+bleed}mm ${spine}mm ${width+bleed}mm;margin:10px auto;background:#fff;color:#171717;overflow:hidden;print-color-adjust:exact;-webkit-print-color-adjust:exact}
section{min-width:0;position:relative;overflow:hidden;padding:${bleed+6}mm 6mm;overflow-wrap:anywhere}
.back{padding-left:${bleed+6}mm;display:flex;flex-direction:column;gap:3mm}
.back p{margin:0;font-size:9pt;line-height:1.35}
.back-image{width:100%;max-height:25%;object-fit:contain;object-position:left}
.logo{max-width:35%;max-height:13mm;object-fit:contain;margin-top:auto;align-self:flex-start}
.spine{writing-mode:vertical-rl;display:grid;place-items:center;padding:${bleed+4}mm 0;font-size:min(9pt,${spine*.65}mm);white-space:nowrap}
.front{display:grid;place-content:center;text-align:center;padding-right:${bleed+6}mm}
.front-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:left}
@media print{body{background:white}header{display:none}main{margin:0}}
</style><header><button onclick="print()">${line}</button> · ${pageWidth} × ${pageHeight} mm</header>
<main><section class="back"><p>${text(data.copy)}</p><p>${text(data.quotes)}</p>${image(data.back,'back-image')}${image(data.logo,'logo')}</section>
<section class="spine">${heading}</section><section class="front">${front||'<h1>'+heading+'</h1>'}</section></main></html>`;
}
