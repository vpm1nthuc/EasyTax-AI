import { readFileSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { buildSampleWorkspace } from '../data/sampleWorkspace';
import { LedgerFile, parseLedger } from '../services/ledgerFile';
import { createMcpServer } from './server';

// stdout là kênh giao thức, mọi thông báo phải ra stderr.
const file = process.env.LEDGER_FILE;
const useSample = process.argv.includes('--sample');

function loadLedger(): LedgerFile | null {
  if (useSample) {
    const { profile, bookEntries } = buildSampleWorkspace(new Date());
    return { exportedAt: 'Dữ liệu mẫu, không có thật', profile: profile!, entries: bookEntries };
  }
  if (!file) return null;
  let json: string;
  try {
    json = readFileSync(file, 'utf8');
  } catch {
    throw new Error('Không mở được tệp trong LEDGER_FILE. Kiểm tra lại đường dẫn.');
  }
  return parseLedger(json);
}

serveStdio(() => createMcpServer(loadLedger));
console.error(`Ledgerstead MCP: ${useSample ? 'dữ liệu mẫu' : file ? 'đọc sổ từ LEDGER_FILE' : 'chưa có sổ, chỉ tra quy định và tính thuế giả định'}.`);
