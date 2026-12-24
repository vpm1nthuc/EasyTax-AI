// Sinh bộ chứng từ thử nghiệm: ảnh trong evals/dataset và đáp án trong evals/dataset/labels.json.
// Mọi tên, số tài khoản, mã số thuế đều bịa; mã số thuế dùng đầu số 99 (không cấp cho tỉnh nào).
// Chạy lại chỉ khi muốn đổi bộ dữ liệu: PLAYWRIGHT_MODULE=<đường dẫn tới playwright> node evals/generate.mjs [tên tập]
// Ba tập: dev để chỉnh; test đã dùng để tìm lỗi một lần; holdout sinh sau khi chốt logic, chỉ để báo cáo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dataset');

// ---------- Ngẫu nhiên có hạt giống ----------
function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, int, pick: (arr) => arr[int(0, arr.length - 1)], chance: (p) => next() < p };
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** Mã số thuế 10 số có chữ số kiểm tra đúng, đầu 99. */
function taxCode(r) {
  const weights = [31, 29, 23, 19, 17, 13, 7, 5, 3];
  for (;;) {
    const d = [9, 9, ...Array.from({ length: 7 }, () => r.int(0, 9))];
    const check = 10 - (d.reduce((s, x, i) => s + x * weights[i], 0) % 11);
    if (check >= 0 && check <= 9) return d.join('') + check;
  }
}

function readTriple(n, full) {
  const D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const [h, t, u] = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
  const out = [];
  if (h || full) out.push(D[h], 'trăm');
  if (t > 1) out.push(D[t], 'mươi');
  else if (t === 1) out.push('mười');
  else if (u && (h || full)) out.push('lẻ');
  if (u) out.push(u === 1 && t > 1 ? 'mốt' : u === 5 && t ? 'lăm' : D[u]);
  return out.join(' ');
}
function inWords(n) {
  const units = ['', 'nghìn', 'triệu', 'tỷ'];
  const groups = [];
  for (let x = n; x > 0; x = Math.floor(x / 1000)) groups.push(x % 1000);
  const text = groups
    .map((g, i) => (g ? `${readTriple(g, i < groups.length - 1)} ${units[i]}`.trim() : ''))
    .reverse().filter(Boolean).join(' ');
  return text[0].toUpperCase() + text.slice(1) + ' đồng';
}

const FMT = [
  (n) => n.toLocaleString('de-DE'),
  (n) => n.toLocaleString('en-US'),
  (n) => n.toLocaleString('de-DE') + ' đ',
];
const strip = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

// ---------- Dữ liệu nền (hư cấu) ----------
const OWNERS = [
  { name: 'Hộ kinh doanh Trà Mây Chiều', person: 'Lâm Thị Hạ Vy', trade: 'food' },
  { name: 'Hộ kinh doanh Mộc Xưởng Gỗ Nhỏ', person: 'Đỗ Quang Khải', trade: 'wood' },
  { name: 'Hộ kinh doanh Tạp Hóa Bến Nắng', person: 'Ngô Bảo Trân', trade: 'grocery' },
];
const SUPPLIERS = ['Công ty TNHH Nông Sản Đồi Sương', 'Công ty Cổ phần Bao Bì Lá Biếc', 'Công ty TNHH MTV Gỗ Thông Vàng', 'Công ty TNHH Thương Mại Sao Khuê Xanh', 'Hợp tác xã Chè Suối Mận', 'Công ty Cổ phần Thiết Bị Bếp An Hòa Phú'];
const CUSTOMERS = ['Công ty TNHH Truyền Thông Gió Mới', 'Quán Cà phê Góc Phượng', 'Trường Mầm Non Hoa Sữa Nhỏ', 'Công ty TNHH Du Lịch Cánh Buồm Đỏ', 'Văn phòng Kiến Trúc Mái Ngói'];
const PEOPLE = ['Trịnh Gia Bách', 'Phan Ngọc Diệp', 'Hồ Minh Châu', 'Tạ Đức Long', 'Vương Thu Uyên', 'Lương Hải Đăng'];
const GOODS = {
  food: [['Trà ô long túi 500g', 185000], ['Sữa đặc lon 380g', 26500], ['Đường cát 1kg', 24000], ['Ly giấy 500ml (thùng)', 640000], ['Bột cacao 1kg', 215000]],
  wood: [['Gỗ thông xẻ 2m', 145000], ['Sơn lót gỗ 5L', 520000], ['Bản lề inox', 18500], ['Đinh vít 4cm (hộp)', 45000], ['Keo dán gỗ 1kg', 78000]],
  grocery: [['Nước suối 500ml (thùng)', 92000], ['Mì gói (thùng)', 118000], ['Dầu ăn 1L', 47500], ['Nước mắm 750ml', 62000], ['Gạo ST 5kg', 175000]],
};
const SOLD = {
  food: [['Set trà chiều 10 người', 1250000], ['Bánh quy bơ (hộp)', 165000], ['Trà sen đóng gói', 210000]],
  wood: [['Kệ sách gỗ 5 tầng', 1850000], ['Bàn học gỗ thông', 2400000], ['Ghế đôn tròn', 320000]],
  grocery: [['Giỏ quà lễ', 450000], ['Nước ngọt (thùng)', 215000], ['Bánh kẹo tổng hợp', 380000]],
};
const BANKS = ['Ngân hàng TMCP Sông Lam Xanh', 'Ngân hàng TMCP Đại Dương Việt', 'Ngân hàng TMCP Bắc Đẩu'];
const STREETS = ['12 Đường Hoa Gạo', '45/7 Đường Lúa Mới', '108 Đường Bờ Kè', '9 Hẻm Cây Bàng'];

function makeDate(r, { ambiguous } = {}) {
  const m = r.int(1, 11);
  const d = ambiguous ? r.int(1, 12) : r.int(13, 28);
  return { y: 2026, m, d, iso: `2026-${pad(m)}-${pad(d)}` };
}
const dmy = (x) => `${pad(x.d)}/${pad(x.m)}/${x.y}`;
const longDate = (x) => `Ngày ${pad(x.d)} tháng ${pad(x.m)} năm ${x.y}`;

function basket(r, list) {
  const n = r.int(2, 4);
  const start = r.int(0, list.length - 1);
  return Array.from({ length: Math.min(n, list.length) }, (_, i) => {
    const [name, price] = list[(start + i) % list.length];
    const qty = r.int(1, 12);
    return { name, price, qty, total: price * qty };
  });
}

// ---------- Mẫu chứng từ. variant 2 chỉ xuất hiện trong tập test ----------
const T = {
  hoa_don_mua(r, o, v) {
    const s = { name: r.pick(SUPPLIERS), tax: taxCode(r) };
    const items = basket(r, GOODS[o.trade]);
    const sub = items.reduce((a, b) => a + b.total, 0);
    const rate = r.pick([8, 10]);
    const vat = Math.round((sub * rate) / 100);
    const date = makeDate(r, { ambiguous: r.chance(0.5) });
    const no = pad(r.int(1, 99999), v === 1 ? 8 : 7);
    const pay = r.pick(['CK', 'TM', 'TM/CK']);
    const f = FMT[r.int(0, 1)];
    const party = (label, name, tax, extra = '') => `<p>${label}: <b>${name}</b><br>Mã số thuế: <b>${tax}</b><br>Địa chỉ: ${r.pick(STREETS)}, TP. Hồ Chí Minh${extra}</p>`;
    const seller = party('Đơn vị bán hàng', s.name, s.tax);
    const buyer = party('Tên đơn vị mua hàng', o.name, o.tax, `<br>Hình thức thanh toán: ${pay}`);
    const meta = `<div class="${v === 0 ? 'right' : 'center'}">Ký hiệu: 1C26T${r.pick(['AA', 'MB', 'KX'])}<br>Số: <b style="color:#b00">${no}</b></div>`;
    const rows = items.map((x, i) => `<tr><td>${i + 1}<td>${x.name}<td class=n>${x.qty}<td class=n>${f(x.price)}<td class=n>${f(x.total)}`).join('');
    const totals = `<tr><td colspan=4 class=n>Cộng tiền hàng:<td class=n>${f(sub)}<tr><td colspan=4 class=n>Thuế suất GTGT: ${rate}% &nbsp; Tiền thuế GTGT:<td class=n>${f(vat)}<tr><td colspan=4 class=n><b>Tổng cộng tiền thanh toán:</b><td class=n><b>${f(sub + vat)}</b>`;
    const html = `${v === 2 ? '' : meta}<h1>HÓA ĐƠN GIÁ TRỊ GIA TĂNG</h1><p class=center><i>${longDate(date)}</i></p>${v === 2 ? `<div class=two><div>${seller}</div><div>${buyer}${meta}</div></div>` : `${seller}<hr>${buyer}`}<table border=1><tr><th>STT<th>Tên hàng hóa, dịch vụ<th>SL<th>Đơn giá<th>Thành tiền</tr>${rows}${totals}</table><p>Số tiền viết bằng chữ: <i>${inWords(sub + vat)}</i></p><div class=two><div class=center>Người mua hàng<br><br><br></div><div class=center>Người bán hàng<br><br>Đã ký điện tử</div></div>`;
    return { html, w: 820, kind: 'single_document', tx: [{ transactionDate: date.iso, documentNumber: no, amount: sub + vat, transactionType: 'Chi phí', paymentMethod: pay === 'CK' ? 'Chuyển khoản' : pay === 'TM' ? 'Tiền mặt' : '', partnerName: s.name, partnerTaxCode: s.tax }] };
  },

  hoa_don_ban(r, o, v) {
    const walkIn = r.chance(0.35);
    const c = { name: walkIn ? '' : r.pick(CUSTOMERS), tax: walkIn ? '' : taxCode(r) };
    const items = basket(r, SOLD[o.trade]);
    const total = items.reduce((a, b) => a + b.total, 0);
    const date = makeDate(r, { ambiguous: r.chance(0.5) });
    const no = pad(r.int(1, 9999), v === 1 ? 4 : 6);
    const hand = v === 1;
    const pay = r.pick(['Tiền mặt', 'Chuyển khoản']);
    const f = FMT[r.int(0, 1)];
    const w = (x) => (hand ? `<span class=hand>${x}</span>` : `<b>${x}</b>`);
    const html = `<div class=two><div><b>${o.name.toUpperCase()}</b><br>MST: ${o.tax}<br>ĐC: ${r.pick(STREETS)}</div><div class=right>Số: ${w(no)}</div></div><h1>${v === 2 ? 'HÓA ĐƠN BÁN LẺ' : 'HÓA ĐƠN BÁN HÀNG'}</h1><p>Người mua: ${walkIn ? '......................................' : w(c.name)}<br>Mã số thuế: ${walkIn ? '......................................' : w(c.tax)}<br>Hình thức thanh toán: ${w(pay)}</p><table border=1><tr><th>TT<th>Tên hàng<th>SL<th>Đơn giá<th>Thành tiền</tr>${items.map((x, i) => `<tr><td>${i + 1}<td>${w(x.name)}<td class=n>${w(x.qty)}<td class=n>${w(f(x.price))}<td class=n>${w(f(x.total))}`).join('')}<tr><td colspan=4 class=n><b>CỘNG</b><td class=n>${w(f(total))}</table><p>Thành tiền (bằng chữ): ${w(inWords(total))}</p><p class=right>${hand ? `Ngày ${w(pad(date.d))} tháng ${w(pad(date.m))} năm ${w(date.y)}` : longDate(date)}</p><div class=two><div class=center>Khách hàng<br><br></div><div class=center>Người viết hóa đơn<br><br></div></div>`;
    return { html, w: 760, kind: 'single_document', tx: [{ transactionDate: date.iso, documentNumber: no, amount: total, transactionType: 'Doanh thu', paymentMethod: pay, partnerName: c.name, partnerTaxCode: c.tax }] };
  },

  phieu_thu: (r, o, v) => cashVoucher(r, o, v, 'thu'),
  phieu_chi: (r, o, v) => cashVoucher(r, o, v, 'chi'),

  bill_nhiet(r, o, v) {
    const s = r.pick(['Siêu thị Vườn Xoài', 'Cửa hàng Xăng dầu Bến Lội', 'Điện máy Trăng Non', 'Nhà sách Đèn Dầu']);
    const items = basket(r, GOODS[o.trade]);
    const gross = items.reduce((a, b) => a + b.total, 0);
    const disc = r.chance(0.5) ? Math.round((gross * 0.05) / 1000) * 1000 : 0;
    const total = gross - disc;
    const cash = r.chance(0.6);
    const given = Math.ceil(total / 100000) * 100000 + (r.chance(0.5) ? 100000 : 0);
    const date = makeDate(r, { ambiguous: r.chance(0.6) });
    const no = `${r.pick(['HD', 'BL', 'POS'])}${r.int(100000, 999999)}`;
    const hasNo = !(v === 1);
    const f = FMT[r.int(0, 1)];
    const when = v === 2 ? `${date.d}/${date.m}/${String(date.y).slice(2)} ${pad(r.int(8, 20))}:${pad(r.int(0, 59))}` : `${dmy(date)} ${pad(r.int(8, 20))}:${pad(r.int(0, 59))}`;
    const line = (a, b, bold) => `<div class=kv${bold ? ' style="font-weight:bold;font-size:19px"' : ''}><span>${a}</span><span>${b}</span></div>`;
    const html = `<div class="mono"><div class=center><b style="font-size:20px">${s.toUpperCase()}</b><br>${r.pick(STREETS)}<br>ĐT: 0900 000 000</div><hr class=dash><div class=center><b>PHIẾU THANH TOÁN</b></div>${hasNo ? line('Số HĐ:', no) : ''}${line('Ngày:', when)}${line('Thu ngân:', 'NV0' + r.int(1, 9))}<hr class=dash>${items.map((x) => `${x.name}${line(`&nbsp;${x.qty} x ${f(x.price)}`, f(x.total))}`).join('')}<hr class=dash>${line('Tạm tính', f(gross))}${disc ? line('Giảm giá', '-' + f(disc)) : ''}${line('PHẢI TRẢ', f(total), true)}${cash ? line('Tiền khách đưa', f(given)) + line('Tiền thối lại', f(given - total)) : line('Chuyển khoản QR', f(total))}<hr class=dash><div class=center>Cảm ơn quý khách!</div></div>`;
    return { html, w: 430, kind: 'single_document', tx: [{ transactionDate: date.iso, documentNumber: hasNo ? no : '', amount: total, transactionType: 'Chi phí', paymentMethod: cash ? 'Tiền mặt' : 'Chuyển khoản', partnerName: s, partnerTaxCode: '' }] };
  },

  bien_lai_ck(r, o, v) {
    const out = r.chance(0.6);
    const other = out ? r.pick([...SUPPLIERS, ...PEOPLE]) : r.pick([...CUSTOMERS, ...PEOPLE]);
    const memo = out
      ? r.pick([['Thanh toan tien hang thang ', 'Chi phí'], ['Tra tien thue mat bang thang ', 'Chi phí'], ['chuyen tien ', ''], ['Thanh toan tien dien thang ', 'Chi phí']])
      : r.pick([['Thanh toan don hang DH', 'Doanh thu'], ['chuyen khoan ', ''], ['Dat coc don hang DH', 'Doanh thu']]);
    const date = makeDate(r, { ambiguous: r.chance(0.5) });
    const amount = r.int(8, 900) * 10000 + r.pick([0, 0, 5000, 2500]);
    const no = `FT26${r.int(100000000, 999999999)}`;
    const acc = () => String(r.int(1000000000, 2147483647));
    const text = memo[0] + (memo[0].endsWith('DH') ? r.int(100, 999) : memo[0].includes('thang') ? date.m : '');
    const f = FMT[r.int(0, 1)];
    const from = out ? o.person : other;
    const to = out ? other : o.person;
    const time = `${pad(r.int(7, 22))}:${pad(r.int(0, 59))}`;
    const kv = (a, b) => `<div class=kv><span style="color:#777">${a}</span><span style="text-align:right;max-width:62%"><b>${b}</b></span></div>`;
    const html = v === 2
      ? `<div style="background:#0b5; color:#fff;padding:18px;text-align:center;border-radius:14px"><div>✓ Chuyển tiền thành công</div><div style="font-size:34px;font-weight:bold">${f(amount)} VND</div><div>${time} - ${dmy(date)}</div></div><br>${kv('Người chuyển', strip(from).toUpperCase())}${kv('Người nhận', strip(to).toUpperCase())}${kv('Số tài khoản nhận', acc())}${kv('Ngân hàng nhận', r.pick(BANKS))}${kv('Lời nhắn', text)}${kv('Mã giao dịch', no)}`
      : `<div class=center style="color:#06c"><b>${r.pick(BANKS)}</b></div><h1 style="font-size:24px">BIÊN LAI CHUYỂN KHOẢN</h1>${kv('Mã giao dịch', no)}${kv('Thời gian', v === 1 ? `${time} ${dmy(date)}` : `${dmy(date)} ${time}:0${r.int(1, 9)}`)}${kv('Tài khoản nguồn', acc())}${kv('Tên người chuyển', strip(from).toUpperCase())}${kv('Tài khoản thụ hưởng', acc())}${kv('Tên người thụ hưởng', strip(to).toUpperCase())}${kv('Số tiền', f(amount) + ' VND')}${kv('Phí giao dịch', '0 VND')}${kv('Nội dung', text)}`;
    return { html, w: 520, kind: 'single_document', tx: [{ transactionDate: date.iso, documentNumber: no, amount, direction: out ? 'debit' : 'credit', transactionType: memo[1], paymentMethod: 'Chuyển khoản', partnerName: strip(other), partnerTaxCode: '' }] };
  },

  uy_nhiem_chi(r, o, v) {
    const s = r.pick(SUPPLIERS);
    const [text, type] = r.pick([['Thanh toán tiền hàng theo hợp đồng số', 'Chi phí'], ['Thanh toán tiền mua nguyên vật liệu, đơn', 'Chi phí'], ['Trả tiền thuê kho, hợp đồng', 'Chi phí']]);
    const date = makeDate(r, { ambiguous: r.chance(0.5) });
    const amount = r.int(20, 1500) * 50000;
    const no = `UNC${pad(r.int(1, 9999), 5)}`;
    const f = FMT[r.int(0, 1)];
    const acc = () => String(r.int(1000000000, 2147483647));
    const payer = `<b>ĐƠN VỊ TRẢ TIỀN</b><br>Tên: ${o.name}<br>Số tài khoản: ${acc()}<br>Tại: ${r.pick(BANKS)}`;
    const payee = `<b>ĐƠN VỊ THỤ HƯỞNG</b><br>Tên: ${s}<br>Số tài khoản: ${acc()}<br>Tại: ${r.pick(BANKS)}`;
    const box = (x) => `<div style="border:1px solid #555;padding:10px;margin:6px 0">${x}</div>`;
    const html = `<div class=two><div><b>${r.pick(BANKS)}</b></div><div class=right>Số: ${no}<br>${v === 1 ? dmy(date) : longDate(date)}</div></div><h1>${v === 2 ? 'LỆNH CHI (PAYMENT ORDER)' : 'ỦY NHIỆM CHI'}</h1>${v === 0 ? box(payer) + box(payee) : `<div class=two><div>${box(payer)}</div><div>${box(payee)}</div></div>`}${box(`Số tiền bằng số: <b>${f(amount)} VND</b><br>Bằng chữ: <i>${inWords(amount)}</i><br>Nội dung: ${text} ${r.int(10, 99)}/2026`)}<div class=two><div class=center>Chủ tài khoản<br><br></div><div class=center>Giao dịch viên<br><br></div></div>`;
    return { html, w: 800, kind: 'single_document', tx: [{ transactionDate: date.iso, documentNumber: no, amount, direction: 'debit', transactionType: type, paymentMethod: 'Chuyển khoản', partnerName: s, partnerTaxCode: '' }] };
  },

  sao_ke(r, o, v) {
    const n = r.int(9, v === 2 ? 22 : 15);
    const month = r.int(1, 11);
    const opening = r.int(200, 900) * 100000;
    const f = FMT[r.int(0, 1)];
    let bal = opening;
    let sumIn = 0;
    let sumOut = 0;
    let day = 1;
    const person = () => strip(r.pick(PEOPLE)).toUpperCase();
    const company = () => strip(r.pick(SUPPLIERS)).toUpperCase();
    const make = [
      () => ['credit', `${person()} thanh toan don hang DH${r.int(100, 999)}`, 'Doanh thu'],
      () => ['credit', `Thu tien ban hang ngay ${pad(day)}/${pad(month)}`, 'Doanh thu'],
      () => ['credit', `${person()} chuyen tien`, ''],
      () => ['credit', `MBVCB.${r.int(1000000, 9999999)}.${person()}.CT tu ${r.int(10000000, 99999999)}`, ''],
      () => ['credit', `${strip(o.person).toUpperCase()} nop tien mat vao tai khoan`, ''],
      () => ['debit', `Thanh toan tien hang cho ${company()}`, 'Chi phí'],
      () => ['debit', `Thanh toan tien dien thang ${month}`, 'Chi phí'],
      () => ['debit', `Phi SMS Banking thang ${month}`, 'Chi phí'],
      () => ['debit', 'Rut tien ATM', ''],
      () => ['debit', `Chuyen tien cho ${person()}`, ''],
      () => ['debit', `Tra tien thue mat bang T${month}/2026`, 'Chi phí'],
    ];
    const tx = [];
    const rows = [];
    for (let i = 0; i < n; i++) {
      day = Math.min(28, day + r.int(0, 3));
      let [direction, text, type] = r.pick(make)();
      let amount = text.startsWith('Phi SMS') ? 11000 : r.int(5, 400) * 25000;
      if (direction === 'debit' && bal - amount < 0) {
        direction = 'credit'; text = `${person()} chuyen tien`; type = '';
      }
      bal += direction === 'credit' ? amount : -amount;
      if (direction === 'credit') sumIn += amount; else sumOut += amount;
      const no = `${pad(month)}${pad(day)}${r.int(100000, 999999)}`;
      const d = `${pad(day)}/${pad(month)}/2026`;
      rows.push(`<tr><td>${d}<td>${no}<td>${text}<td class=n>${direction === 'debit' ? f(amount) : ''}<td class=n>${direction === 'credit' ? f(amount) : ''}<td class=n>${f(bal)}`);
      tx.push({ transactionDate: `2026-${pad(month)}-${pad(day)}`, documentNumber: no, amount, direction, transactionType: type, paymentMethod: 'Chuyển khoản' });
    }
    const [inH, outH] = v === 1 ? ['Tiền vào', 'Tiền ra'] : ['Phát sinh có', 'Phát sinh nợ'];
    const html = `<div class=two><div><b>${r.pick(BANKS)}</b></div><div class=right>Tài khoản: ${r.int(1000000000, 2147483647)}<br>Chủ TK: ${strip(o.person).toUpperCase()}</div></div><h1 style="font-size:23px">SAO KÊ TÀI KHOẢN</h1><p class=center>Từ ngày 01/${pad(month)}/2026 đến ngày 28/${pad(month)}/2026</p><table border=1 style="font-size:${v === 2 ? 12.5 : 14}px"><tr><th>Ngày GD<th>Số tham chiếu<th>Nội dung giao dịch<th>${outH}<th>${inH}<th>Số dư</tr><tr><td colspan=5><b>Số dư đầu kỳ</b><td class=n><b>${f(opening)}</b>${rows.join('')}<tr><td colspan=3><b>Cộng phát sinh</b><td class=n><b>${f(sumOut)}</b><td class=n><b>${f(sumIn)}</b><td><tr><td colspan=5><b>Số dư cuối kỳ</b><td class=n><b>${f(bal)}</b></table>`;
    return { html, w: 980, kind: 'bank_statement', tx };
  },

  bang_ke(r, o, v) {
    const n = r.int(6, v === 2 ? 14 : 10);
    const month = r.int(1, 11);
    const f = FMT[r.int(0, 1)];
    const buy = r.chance(0.4);
    let day = 1;
    const tx = [];
    const rows = [];
    for (let i = 0; i < n; i++) {
      day = Math.min(28, day + r.int(1, 3));
      const [item, price] = r.pick((buy ? GOODS : SOLD)[o.trade]);
      const amount = price * r.int(1, 6);
      const no = `${buy ? 'PN' : 'BH'}${pad(r.int(1, 999), 4)}`;
      const partner = r.pick(buy ? SUPPLIERS : [...CUSTOMERS, 'Khách lẻ']);
      rows.push(`<tr><td>${i + 1}<td>${pad(day)}/${pad(month)}/2026<td>${no}<td>${partner}<td>${item}<td class=n>${f(amount)}`);
      tx.push({ transactionDate: `2026-${pad(month)}-${pad(day)}`, documentNumber: no, amount, transactionType: buy ? 'Chi phí' : 'Doanh thu', partnerName: partner });
    }
    const total = tx.reduce((a, b) => a + b.amount, 0);
    const html = `<b>${o.name.toUpperCase()}</b><br>MST: ${o.tax}<h1 style="font-size:23px">BẢNG KÊ ${buy ? 'MUA HÀNG' : 'BÁN HÀNG'} THÁNG ${pad(month)}/2026</h1><table border=1 style="font-size:14px"><tr><th>STT<th>Ngày<th>Số CT<th>${buy ? 'Nhà cung cấp' : 'Khách hàng'}<th>Mặt hàng<th>Số tiền</tr>${rows.join('')}<tr><td colspan=5><b>TỔNG CỘNG</b><td class=n><b>${f(total)}</b></table><p class=right>Người lập bảng</p>`;
    return { html, w: 900, kind: 'transaction_list', tx };
  },
};

function cashVoucher(r, o, v, dir) {
  const thu = dir === 'thu';
  const who = r.pick(thu ? [...CUSTOMERS, ...PEOPLE] : [...SUPPLIERS, ...PEOPLE]);
  const reason = r.pick(thu
    ? ['Thu tiền bán hàng', 'Khách trả tiền đặt hàng', 'Thu nốt tiền đơn hàng đã giao']
    : ['Trả tiền mua nguyên vật liệu', 'Chi trả tiền điện, nước', 'Trả tiền công thợ', 'Trả tiền hàng cho nhà cung cấp']);
  const date = makeDate(r, { ambiguous: r.chance(0.5) });
  const amount = r.int(4, 600) * 25000;
  const blankNo = r.chance(0.25);
  const no = `${thu ? 'PT' : 'PC'}${pad(r.int(1, 999), v === 2 ? 4 : 3)}`;
  const hand = v !== 0;
  const w = (x) => (hand ? `<span class=hand>${x}</span>` : `<b>${x}</b>`);
  const f = FMT[r.int(0, 2)];
  const html = `<div class=two><div><b>${o.name}</b><br>Địa chỉ: ${r.pick(STREETS)}</div><div class=right>Mẫu số 0${thu ? 1 : 2} - TT<br>Số: ${blankNo ? '...............' : w(no)}</div></div><h1>PHIẾU ${thu ? 'THU' : 'CHI'}</h1><p class=center>Ngày ${w(pad(date.d))} tháng ${w(pad(date.m))} năm ${w(date.y)}</p><p>Họ và tên người ${thu ? 'nộp' : 'nhận'} tiền: ${w(who)}<br>Lý do ${thu ? 'nộp' : 'chi'}: ${w(reason)}<br>Số tiền: ${w(f(amount))}<br>Viết bằng chữ: ${w(inWords(amount))}<br>Kèm theo: ${r.int(1, 3)} chứng từ gốc</p><div class=two><div class=center>Người lập phiếu<br><br><br></div><div class=center>Người ${thu ? 'nộp' : 'nhận'} tiền<br><br><br></div><div class=center>Thủ quỹ<br><br><br></div></div>`;
  return { html, w: 780, kind: 'single_document', tx: [{ transactionDate: date.iso, documentNumber: blankNo ? '' : no, amount, transactionType: thu ? 'Doanh thu' : 'Chi phí', paymentMethod: 'Tiền mặt', partnerName: who, partnerTaxCode: '' }] };
}

// ---------- Chất lượng ảnh ----------
const QUALITY = {
  ro: { scale: 1.6, jpeg: 85, css: '', bg: '#fff' },
  chup: { scale: 1.3, jpeg: 60, css: 'transform:perspective(1600px) rotateX(4deg) rotateY(-3deg) rotate(ROTdeg);filter:contrast(.9) sepia(.12)', bg: '#6f5b47', shade: true },
  kem: { scale: 0.85, jpeg: 38, css: 'transform:rotate(ROTdeg);filter:blur(.55px) contrast(.72) brightness(.95)', bg: '#4a4a4a', shade: true },
};

const page = (d, q, rot) => `<!doctype html><meta charset=utf-8><style>
body{margin:0;background:${q.bg};padding:${q.shade ? 36 : 0}px;width:${d.w}px;font:16px/1.5 "Times New Roman",serif;color:#111}
#p{position:relative;background:#fffef9;padding:26px 30px;${q.css.replace('ROT', rot)}}
h1{text-align:center;font-size:27px;margin:10px 0}table{width:100%;border-collapse:collapse}td,th{padding:4px 6px;vertical-align:top}
.n{text-align:right;white-space:nowrap}.right{text-align:right}.center{text-align:center}.two{display:flex;gap:16px}.two>*{flex:1}
.hand{font-family:"Segoe Print","Comic Sans MS",cursive;color:#1a2f8a;font-size:.95em}.mono{font-family:Consolas,monospace;font-size:15px}
.kv{display:flex;justify-content:space-between;gap:10px;padding:3px 0}.dash{border:0;border-top:1px dashed #333}
.shade{position:absolute;inset:0;background:linear-gradient(115deg,rgba(0,0,0,.28),transparent 45%)}
</style><div id=p>${d.html}<div style="font:10px Arial;color:#999;text-align:center;margin-top:8px">MẪU THỬ NGHIỆM - DỮ LIỆU HƯ CẤU, KHÔNG CÓ GIÁ TRỊ</div>${q.shade ? '<div class=shade></div>' : ''}</div>`;

const plan = [];
Object.keys(T).forEach((type, ti) => {
  // dev: 3 ảnh, bố cục 0-1. test: 5 ảnh, thêm bố cục 2 chưa từng xuất hiện khi chỉnh prompt.
  [[0, 'ro'], [1, 'chup'], [0, 'kem']].forEach(([v, q], i) => plan.push({ split: 'dev', type, v, q, seed: 1000 + ti * 50 + i }));
  const mix = [[0, 'chup'], [1, 'kem'], [2, 'ro'], [2, 'chup'], [2, 'kem']];
  mix.forEach(([v, q], i) => plan.push({ split: 'test', type, v, q, seed: 9000 + ti * 50 + i }));
  mix.forEach(([v, q], i) => plan.push({ split: 'holdout', type, v, q, seed: 52000 + ti * 50 + i }));
});

const only = process.argv[2];
const labelsFile = path.join(OUT, 'labels.json');
const existing = only && fs.existsSync(labelsFile) ? JSON.parse(fs.readFileSync(labelsFile, 'utf8')) : [];

const mod = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright';
const { chromium } = await import(mod);
const browser = await chromium.launch();
const labels = new Array(plan.length);
let cursor = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let i = cursor++; i < plan.length; i = cursor++) {
    const p = plan[i];
    if (only && p.split !== only) {
      labels[i] = null;
      continue;
    }
    const r = rng(p.seed);
    const o = { ...r.pick(OWNERS), tax: taxCode(r) };
    const doc = T[p.type](r, o, p.v);
    const q = QUALITY[p.q];
    const id = `${p.split}-${p.type}-${plan.slice(0, i).filter((x) => x.split === p.split && x.type === p.type).length + 1}`;
    const tab = await browser.newPage({ viewport: { width: doc.w + (q.shade ? 72 : 0), height: 400 }, deviceScaleFactor: q.scale });
    await tab.setContent(page(doc, q, ((r.next() - 0.5) * 5).toFixed(2)));
    await tab.screenshot({ path: path.join(OUT, `${id}.jpg`), type: 'jpeg', quality: q.jpeg, fullPage: true });
    await tab.close();
    labels[i] = { id, split: p.split, type: p.type, layout: p.v, quality: p.q, owner: { businessName: o.name, ownerFullName: o.person, taxCode: o.tax }, documentKind: doc.kind, transactions: doc.tx };
  }
}));
await browser.close();
const kept = existing.filter((l) => l.split !== only);
const merged = [...kept, ...labels.filter(Boolean)];
fs.writeFileSync(labelsFile, JSON.stringify(merged, null, 1) + '\n');
console.log(`${merged.length} chứng từ, ${merged.reduce((s, l) => s + l.transactions.length, 0)} giao dịch`);
