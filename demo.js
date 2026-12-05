const text = {
  empty: "Open the actual comparison or choose two files.",
  missingFiles: "Choose both the previous CSV and the new CSV.",
  loading: "Reading and comparing the two files.",
  sample: "Comparing three actual product aggregates from two warehouse snapshots. Amounts are in USD.",
  tooLarge: "The file exceeds the 5 MiB limit.",
  encoding: "Save the file as a UTF-8 CSV.",
  unreadable: "The file could not be read. Check that it is a CSV.",
  header: "Include one period, line_id and amount column. Item and quantity are the optional columns.",
  quote: "A field contains incorrectly formatted quotation marks.",
  rowLimit: "The file exceeds the 50,000-row limit.",
  emptyFile: "The file contains no data rows.",
  badRow: "Row {row} has an invalid value. Check the column count, period, row ID, quantity or amount for the selected currency.",
  duplicate: "Row {row} repeats a row ID in the same period.",
  missing: "Missing period",
  newPeriod: "New period to verify",
  changed: "Difference found",
  matched: "Match",
  holdConclusion: "Review these differences before publication. Check new or missing periods and changed rows against the source records.",
  matchedConclusion: "Both files match on periods, row IDs and the fields compared.",
  displayLimit: "The table shows the first 120 periods. The comparison covers both files in full.",
  lineLimit: "The table shows the first 100 rows.",
  lineCount: "{count} rows match the current filter.",
  itemLimit: "The filter lists the first 200 products.",
  allItems: "All products"
};

const lineStatuses = {
  missing: "Missing row",
  newPeriod: "New row",
  changed: text.changed,
  matched: text.matched
};

const sourceLabels = {
  approved: "Previous CSV",
  candidate: "New CSV"
};

const approvedSample = "period,line_id,amount,item,quantity\n2026-11,P01,13964.28,Beef marrow bones,6126.510\n2026-11,P02,12082.30,Beef rib bones,7964.500\n2026-11,P03,49687.41,Beef leg meat,5503.560\n";
const candidateSample = "period,line_id,amount,item,quantity\n2026-11,P01,13964.28,Beef marrow bones,6126.510\n2026-11,P02,12082.30,Beef rib bones,7964.500\n2026-11,P03,49687.41,Beef leg meat,5503.560\n";
const maxBytes = 5 * 1024 * 1024;
const maxRows = 50000;
const maxPeriodsShown = 120;
const maxLinesShown = 100;
const maxItemsShown = 200;
const fields = ['ky', 'ma_dong', 'so_tien'];
const optionalFields = ['mat_hang', 'so_luong'];
const headerAliases = new Map([
  ['period', 'ky'], ['line_id', 'ma_dong'], ['amount', 'so_tien'],
  ['item', 'mat_hang'], ['quantity', 'so_luong']
]);
const locale = "en";
const format = new Intl.NumberFormat(locale);
const decimalSeparator = format.formatToParts(1.5).find((part) => part.type === 'decimal').value;

class CsvError extends Error {}

function* readCsvRows(csv, delimiter) {
  let row = [];
  let field = '';
  let insideQuotes = false;
  let closedQuote = false;

  for (let i = 0; i <= csv.length; i++) {
    const char = csv[i];
    if (insideQuotes) {
      if (char === undefined) throw new CsvError(text.quote);
      if (char !== '"') {
        field += char;
      } else if (csv[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        insideQuotes = false;
        closedQuote = true;
      }
    } else if (char === delimiter || char === '\n' || char === '\r' || char === undefined) {
      row.push(field);
      field = '';
      closedQuote = false;
      if (char === delimiter) continue;
      if (row.length !== 1 || row[0].trim()) yield row;
      row = [];
      if (char === '\r' && csv[i + 1] === '\n') i++;
    } else if (char === '"' && !field && !closedQuote) {
      insideQuotes = true;
    } else {
      if (closedQuote || char === '"') throw new CsvError(text.quote);
      field += char;
    }
  }
}

function readHeader(csv) {
  for (const delimiter of [',', ';']) {
    const rows = readCsvRows(csv, delimiter);
    try {
      const header = rows.next().value?.map((column) => {
        const normalized = column.trim().toLowerCase();
        return headerAliases.get(normalized) ?? normalized;
      });
      if (header && new Set(header).size === header.length && fields.every((column) => header.includes(column)) && header.every((column) => fields.includes(column) || optionalFields.includes(column))) {
        return { rows, header };
      }
    } catch (error) {
      if (!(error instanceof CsvError)) throw error;
    }
  }
  throw new CsvError(text.header);
}

function toScaledInteger(value, places) {
  const [whole, fraction = ''] = value.replace(/^[+-]/, '').split('.');
  const scaled = BigInt(whole + fraction.padEnd(places, '0'));
  return value.startsWith('-') ? -scaled : scaled;
}

function displayMoney(value, currency) {
  if (value === undefined) return '—';
  if (currency === 'VND') return format.format(value / 100n);
  const unsigned = value < 0n ? -value : value;
  const fraction = String(unsigned % 100n).padStart(2, '0');
  return `${value < 0n ? '−' : ''}${format.format(unsigned / 100n)}${decimalSeparator}${fraction}`;
}

function displayQuantity(value) {
  if (value === null || value === undefined) return '—';
  const unsigned = value < 0n ? -value : value;
  const decimal = String(unsigned % 1000n).padStart(3, '0').replace(/0+$/, '');
  return `${value < 0n ? '−' : ''}${format.format(unsigned / 1000n)}${decimal ? decimalSeparator + decimal : ''}`;
}

function readLedger(csv, currency) {
  const { rows, header } = readHeader(csv.replace(/^\uFEFF/, ''));
  const [periodColumn, idColumn, amountColumn, itemColumn, quantityColumn] = [...fields, ...optionalFields].map((key) => header.indexOf(key));
  const validAmount = currency === 'VND' ? /^[+-]?\d{1,18}$/ : /^[+-]?\d{1,18}(?:\.\d{1,2})?$/;
  const periods = new Map();
  let rowNumber = 1;

  for (const row of rows) {
    rowNumber++;
    if (rowNumber > maxRows + 1) throw new CsvError(text.rowLimit);
    if (row.length !== header.length) throw new CsvError(text.badRow.replace('{row}', rowNumber));

    const period = row[periodColumn].trim();
    const id = row[idColumn].trim();
    const amount = row[amountColumn].trim();
    const item = row[itemColumn]?.trim() ?? '';
    const quantity = row[quantityColumn]?.trim() ?? '';
    if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(period) || !id || [id, item].some((value) => value.length > 128 || /[\u0000-\u001F\u007F]/.test(value)) || !validAmount.test(amount) || (quantity && !/^[+-]?\d{1,15}(?:\.\d{1,3})?$/.test(quantity))) {
      throw new CsvError(text.badRow.replace('{row}', rowNumber));
    }
    if (!periods.has(period)) periods.set(period, { lines: new Map(), total: 0n });
    const record = periods.get(period);
    if (record.lines.has(id)) throw new CsvError(text.duplicate.replace('{row}', rowNumber));
    const value = toScaledInteger(amount, 2);
    record.lines.set(id, { value, item, quantity: quantity ? toScaledInteger(quantity, 3) : null });
    record.total += value;
  }

  if (!periods.size) throw new CsvError(text.emptyFile);
  return periods;
}

function compareLine(before, after) {
  if (!before) return 'newPeriod';
  if (!after) return 'missing';
  return before.value === after.value && before.quantity === after.quantity && before.item === after.item ? 'matched' : 'changed';
}

function* compareLines(comparison) {
  for (const { period, before, after } of comparison) {
    const ids = new Set([...(before?.lines.keys() ?? []), ...(after?.lines.keys() ?? [])]);
    for (const id of ids) {
      const original = before?.lines.get(id);
      const candidate = after?.lines.get(id);
      yield { period, id, original, candidate, status: compareLine(original, candidate) };
    }
  }
}

function comparePeriods(approved, candidate) {
  const periods = [...new Set([...approved.keys(), ...candidate.keys()])].sort();
  return periods.map((period) => {
    const before = approved.get(period);
    const after = candidate.get(period);
    if (!after) return { period, before, after, changes: before.lines.size, status: 'missing' };
    if (!before) return { period, before, after, changes: after.lines.size, status: 'newPeriod' };

    let changes = 0;
    for (const [id, row] of before.lines) {
      if (compareLine(row, after.lines.get(id)) !== 'matched') changes++;
    }
    for (const id of after.lines.keys()) {
      if (!before.lines.has(id)) changes++;
    }
    return { period, before, after, changes, status: changes ? 'changed' : 'matched' };
  });
}

async function readFile(file, label, currency) {
  try {
    if (file.size > maxBytes) throw new CsvError(text.tooLarge);
    const bytes = await file.arrayBuffer();
    let decoded;
    try {
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new CsvError(text.encoding);
    }
    return readLedger(decoded, currency);
  } catch (error) {
    const reason = error instanceof CsvError ? error.message : text.unreadable;
    throw new CsvError(`${label}. ${reason}`);
  }
}

function setupReleaseTool(form) {
  const approvedInput = form.querySelector('#release-approved');
  const candidateInput = form.querySelector('#release-candidate');
  const currencyInput = form.querySelector('#release-currency');
  const itemInput = form.querySelector('#release-item');
  const feedback = form.querySelector('#release-feedback');
  const results = form.querySelector('#release-results');
  const body = form.querySelector('#release-results-body');
  const lineResults = form.querySelector('#release-lines');
  const lineBody = form.querySelector('#release-lines-body');
  const lineNote = form.querySelector('#release-line-note');
  const periodColumns = Array.from(results.querySelectorAll('thead th'), (cell) => cell.textContent);
  const lineColumns = Array.from(lineResults.querySelectorAll('thead th'), (cell) => cell.textContent);
  let revision = 0;
  let currentComparison;
  let currentCurrency;
  let itemsTruncated = false;

  function reset(message) {
    results.hidden = true;
    lineResults.hidden = true;
    body.replaceChildren();
    lineBody.replaceChildren();
    itemInput.replaceChildren();
    lineNote.textContent = '';
    feedback.textContent = message;
    currentComparison = undefined;
  }

  function addCell(row, value, numeric = false) {
    const cell = document.createElement('td');
    if (numeric) cell.className = 'number';
    cell.textContent = value;
    row.append(cell);
  }

  function addRowHeading(row, value) {
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = value;
    row.append(heading);
  }

  function labelCells(row, columns) {
    Array.from(row.cells).forEach((cell, index) => { cell.dataset.label = columns[index]; });
  }

  function displayLines() {
    if (!currentComparison) return;
    const fragment = document.createDocumentFragment();
    let count = 0;
    const item = itemInput.value;
    for (const { period, id, original, candidate, status } of compareLines(currentComparison)) {
      if (item && original?.item !== item && candidate?.item !== item) continue;
      count++;
      if (count > maxLinesShown) continue;

      const row = document.createElement('tr');
      addRowHeading(row, `${period} / ${id}`);
      const names = [...new Set([original?.item, candidate?.item].filter(Boolean))];
      addCell(row, names.join(' / ') || '—');
      addCell(row, displayQuantity(original?.quantity), true);
      addCell(row, displayQuantity(candidate?.quantity), true);
      addCell(row, displayMoney(original?.value, currentCurrency), true);
      addCell(row, displayMoney(candidate?.value, currentCurrency), true);
      addCell(row, lineStatuses[status]);
      labelCells(row, lineColumns);
      fragment.append(row);
    }
    lineBody.replaceChildren(fragment);
    lineNote.textContent = [text.lineCount.replace('{count}', format.format(count)), count > maxLinesShown ? text.lineLimit : '', itemsTruncated ? text.itemLimit : ''].filter(Boolean).join(' ');
  }

  function display(comparison, currency, prefix = '') {
    const fragment = document.createDocumentFragment();
    for (const { period, before, after, changes, status } of comparison.slice(0, maxPeriodsShown)) {
      const row = document.createElement('tr');
      addRowHeading(row, period);
      addCell(row, before ? format.format(before.lines.size) : '—', true);
      addCell(row, after ? format.format(after.lines.size) : '—', true);
      addCell(row, displayMoney(before?.total, currency), true);
      addCell(row, displayMoney(after?.total, currency), true);
      addCell(row, format.format(changes), true);
      addCell(row, text[status]);
      labelCells(row, periodColumns);
      fragment.append(row);
    }
    body.replaceChildren(fragment);
    results.hidden = false;
    const conclusion = comparison.some((row) => row.status !== 'matched') ? text.holdConclusion : text.matchedConclusion;
    feedback.textContent = [prefix, conclusion, comparison.length > maxPeriodsShown ? text.displayLimit : ''].filter(Boolean).join(' ');

    currentComparison = comparison;
    currentCurrency = currency;
    const items = new Set();
    for (const { original, candidate } of compareLines(comparison)) {
      if (original?.item) items.add(original.item);
      if (candidate?.item) items.add(candidate.item);
      if (items.size > maxItemsShown) break;
    }
    itemsTruncated = items.size > maxItemsShown;
    itemInput.replaceChildren(new Option(text.allItems, ''));
    for (const item of [...items].slice(0, maxItemsShown).sort((a, b) => a.localeCompare(b, locale))) {
      itemInput.append(new Option(item, item));
    }
    lineResults.hidden = false;
    displayLines();
  }

  itemInput.addEventListener('change', displayLines);

  for (const input of [approvedInput, candidateInput, currencyInput]) {
    input.addEventListener('change', () => {
      revision++;
      reset(text.empty);
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const attempt = ++revision;
    const approved = approvedInput.files[0];
    const candidate = candidateInput.files[0];
    const currency = currencyInput.value;
    if (!approved || !candidate) {
      reset(text.missingFiles);
      return;
    }
    reset(text.loading);
    try {
      const [before, after] = await Promise.all([readFile(approved, sourceLabels.approved, currency), readFile(candidate, sourceLabels.candidate, currency)]);
      if (attempt === revision) display(comparePeriods(before, after), currency);
    } catch (error) {
      if (attempt === revision) reset(error instanceof CsvError ? error.message : text.unreadable);
    }
  });

  form.querySelector('#release-sample').addEventListener('click', () => {
    revision++;
    approvedInput.value = '';
    candidateInput.value = '';
    currencyInput.value = 'USD';
    try {
      display(comparePeriods(readLedger(approvedSample, 'USD'), readLedger(candidateSample, 'USD')), 'USD', text.sample);
    } catch (error) {
      reset(error instanceof CsvError ? error.message : text.unreadable);
    }
  });

}

const releaseTool = document.getElementById('release-tool');
if (releaseTool) setupReleaseTool(releaseTool);
