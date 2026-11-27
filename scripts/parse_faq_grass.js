const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');
const td = new TextDecoder('euc-kr');

function readSmart(file) {
  const b = fs.readFileSync(path.join(rawDir, file));
  const u = b.toString('utf8');
  return u.includes('\uFFFD') ? td.decode(b) : u;
}

// Proper CSV parser supporting quoted multiline fields
function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell.trim()); cell = ''; }
      else if (ch === '\r' && next === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; i++; }
      else if (ch === '\n' || ch === '\r') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
  }
  if (cell.length || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}

const faqRows = parseCSV(readSmart('faq.csv'));
console.log('FAQ headers:', faqRows[0], 'count:', faqRows.length - 1);
const faqs = faqRows.slice(1).filter(r => r.length >= 5 && r[3]).map(r => ({
  seq: r[0], category: r[2], q: r[3], a: r[4], date: r[5] || ''
}));
console.log('Olympic Park FAQs:', faqs.filter(f => f.category.includes('올림픽')).length, 'of', faqs.length);
faqs.filter(f => f.category.includes('올림픽') || f.category.includes('한국체육')).slice(0, 15).forEach((f, i) =>
  console.log(`  ${i + 1}. [${f.category}] ${f.q} => ${f.a.replace(/\s+/g, ' ').slice(0, 80)}`)
);

const grassRows = parseCSV(readSmart('grass_facilities.csv'));
console.log('\nGrass headers:', grassRows[0], 'count:', grassRows.length - 1);
const grass = grassRows.slice(1).filter(r => r.length >= 4 && r[1]).map(r => ({
  seq: r[0], place: r[1], type: r[2], content: r[3], url: r[4] || ''
}));
console.log(grass);

const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));
bundle.faqs = faqs;
bundle.grass = grass;
fs.writeFileSync(path.join(procDir, 'webapp_bundle.json'), JSON.stringify(bundle, null, 2), 'utf8');
console.log('\nUpdated webapp_bundle.json with FAQs & grass facilities!');
