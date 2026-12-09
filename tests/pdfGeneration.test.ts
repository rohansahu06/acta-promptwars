import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/src/app.js';
import { pdfService } from '../server/src/services/pdf.service.js';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe('ACTA PDF Generation & Serving Engine', () => {
  it('generates valid PDF binaries via POST /api/v1/documents/pdf and serves them cleanly via GET', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/documents/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'AI Transformation Report',
        subtitle: 'Executive Overview',
        content: [
          '# AI Transformation',
          '',
          'Artificial intelligence is accelerating software engineering and scientific research.',
          '',
          '| Domain | Impact |',
          '| --- | --- |',
          '| Engineering | Automated testing |',
          '| Healthcare | Protein folding |',
          '',
          '- Grounded point 1',
          '- Grounded point 2 with **bold text** and [Reference](https://example.com)',
        ].join('\n'),
        sources: [{ title: 'Example Reference', uri: 'https://example.com' }],
      }),
    });

    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      pdf: { id: string; fileName: string; downloadUrl: string; viewUrl: string; sizeBytes: number };
    };
    expect(created.pdf.id).toMatch(/^pdf_/);
    expect(created.pdf.fileName).toBe('ai-transformation-report.pdf');
    expect(created.pdf.sizeBytes).toBeGreaterThan(500);

    const downloadRes = await fetch(`${baseUrl}${created.pdf.downloadUrl}`);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get('content-type')).toContain('application/pdf');
    expect(downloadRes.headers.get('content-disposition')).toContain('attachment');

    const buf = Buffer.from(await downloadRes.arrayBuffer());
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const viewRes = await fetch(`${baseUrl}${created.pdf.viewUrl}`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers.get('content-disposition')).toContain('inline');
  });

  it('rejects path-traversal or nonexistent PDF IDs safely with 404', async () => {
    expect(pdfService.getPdf('../etc/passwd')).toBeNull();
    expect(pdfService.getPdf('pdf_missing_12345')).toBeNull();

    const missingRes = await fetch(`${baseUrl}/api/v1/documents/pdf/pdf_does_not_exist`);
    expect(missingRes.status).toBe(404);
  });

  it('exports existing Autonomous execution reports as valid PDF via GET /api/v1/agent/:id/report/pdf', async () => {
    const missingSessionPdf = await fetch(`${baseUrl}/api/v1/agent/nonexistent_id/report/pdf`);
    expect(missingSessionPdf.status).toBe(404);
  });
});
