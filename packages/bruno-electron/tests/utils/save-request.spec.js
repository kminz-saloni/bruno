const fs = require('fs');
const fsPromises = require('fs/promises');
const os = require('os');
const path = require('path');
const { writeRequestFile } = require('../../src/utils/save-request');

describe('writeRequestFile', () => {
  let dir;
  let request;
  const saved = 'get {\n  url: https://example.com\n}\n';

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bruno-save-'));
    request = path.join(dir, 'request.bru');
    fs.writeFileSync(request, saved, { mode: 0o644 });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  });

  it('keeps the saved request intact when the disk fills after a partial write', async () => {
    const full = Object.assign(new Error('No space left on device'), { code: 'ENOSPC' });
    jest.spyOn(fsPromises, 'writeFile').mockImplementationOnce(async (file) => {
      await file.writeFile('partial');
      throw full;
    });

    await expect(writeRequestFile(request, 'replacement', dir)).rejects.toBe(full);
    expect(fs.readFileSync(request, 'utf8')).toBe(saved);
    expect(fs.readdirSync(dir)).toEqual(['request.bru']);
  });

  it('cleans up and allows a retry when the destination is locked', async () => {
    const busy = Object.assign(new Error('File busy'), { code: 'EBUSY' });
    jest.spyOn(fsPromises, 'rename').mockRejectedValueOnce(busy);

    await expect(writeRequestFile(request, 'replacement', dir)).rejects.toBe(busy);
    expect(fs.readFileSync(request, 'utf8')).toBe(saved);
    expect(fs.readdirSync(dir)).toEqual(['request.bru']);

    await writeRequestFile(request, 'retried', dir);
    expect(fs.readFileSync(request, 'utf8')).toBe('retried');
  });

  it('saves complete UTF-8 content and preserves the existing mode', async () => {
    const mode = fs.statSync(request).mode;
    const content = 'meta {\r\n  name: café\r\n}\r\n';
    await writeRequestFile(request, content, dir);
    expect(fs.readFileSync(request, 'utf8')).toBe(content);
    expect(fs.statSync(request).mode).toBe(mode);
    expect(fs.readdirSync(dir)).toEqual(['request.bru']);
  });

  it('keeps hard-linked requests in sync', async () => {
    const link = path.join(dir, 'linked.bru');
    fs.linkSync(request, link);
    await writeRequestFile(link, 'edited', dir);
    expect(fs.readFileSync(request, 'utf8')).toBe('edited');
  });

  it('refuses to stage a request outside the collection through a directory link', async () => {
    const root = path.join(dir, 'collection');
    fs.mkdirSync(root);
    const outside = path.join(dir, 'outside');
    fs.mkdirSync(outside);
    const other = path.join(outside, 'request.bru');
    fs.writeFileSync(other, saved);
    fs.symlinkSync(outside, path.join(root, 'linked'), 'junction');
    const linked = path.join(root, 'linked', 'request.bru');

    await expect(writeRequestFile(linked, 'replacement', root)).rejects.toThrow('inside the collection');
    expect(fs.readFileSync(other, 'utf8')).toBe(saved);
  });

  it('does not bring back a request deleted during a save', async () => {
    jest.spyOn(fsPromises, 'writeFile').mockImplementationOnce(async (file, content) => {
      await file.writeFile(content);
      fs.unlinkSync(request);
    });

    await expect(writeRequestFile(request, 'replacement', dir)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it.each(['edit', 'replace'])('preserves an external %s made while staging the save', async (change) => {
    jest.spyOn(fsPromises, 'writeFile').mockImplementationOnce(async (file, content) => {
      await file.writeFile(content);
      if (change === 'replace') {
        fs.renameSync(request, path.join(dir, 'previous.bru'));
      }
      fs.writeFileSync(request, 'external change');
    });

    await expect(writeRequestFile(request, 'replacement', dir)).rejects.toThrow('changed while saving');
    expect(fs.readFileSync(request, 'utf8')).toBe('external change');
    expect(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('serializes concurrent saves to the same request', async () => {
    await Promise.all([writeRequestFile(request, 'first', dir), writeRequestFile(request, 'last', dir)]);
    expect(fs.readFileSync(request, 'utf8')).toBe('last');
    expect(fs.readdirSync(dir)).toEqual(['request.bru']);
  });
});
