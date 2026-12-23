// 드라이브 발행 폴더에서 발행일이 된 글과 그림을 src/content/posts 로 가져온다.
// Actions 로그는 공개되므로 글 내용, 빌드 출력, 아직 발행일이 안 된 파일 이름은 찍지 않는다.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { today } from '../src/lib/today.ts';

const { DRIVE_FOLDER_ID, DRIVE_TOKEN, DRIVE_API = 'https://www.googleapis.com/drive/v3' } = process.env;
const POSTS = 'src/content/posts';
const POST_NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const IMAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:svg|png|jpe?g|webp|gif)$/;
const IMAGE_LINK = /!\[[^\]]*\]\(\s*<?(?:\.\/)?images\/([^)\s>]+)/g;
const FOLDER = 'application/vnd.google-apps.folder';
const FIELDS = ['title', 'publishDate', 'category', 'tags', 'sourceIds', 'summary'];
const astro = join(dirname(createRequire(import.meta.url).resolve('astro/package.json')), 'bin', 'astro.mjs');

async function drive(path, params) {
  const url = `${DRIVE_API}/files${path}?${new URLSearchParams(params)}`;
  for (let attempt = 1; ; attempt += 1) {
    let status = '연결 실패';
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${DRIVE_TOKEN}` },
        signal: AbortSignal.timeout(60_000),
      });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      status = response.status;
    } catch {
      // 주소가 담긴 원래 오류 대신 아래에서 상태만 알린다.
    }
    const retryable = typeof status !== 'number' || status === 429 || status >= 500;
    if (!retryable || attempt === 3) throw new Error(`드라이브 응답 오류(${status})`);
    await wait(attempt * 1000);
  }
}

/** 폴더 안을 읽는다. 발행 폴더 > 글 폴더 > images 까지만 내려간다. */
async function readFolder(id, depth = 2) {
  const entries = [];
  let pageToken = '';
  do {
    const page = JSON.parse(await drive('', {
      q: `'${id}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType)',
      pageSize: '1000',
      ...(pageToken && { pageToken }),
    }));
    entries.push(...page.files);
    pageToken = page.nextPageToken;
  } while (pageToken);
  const folders = [];
  if (depth > 0) {
    for (const entry of entries.filter(({ mimeType }) => mimeType === FOLDER)) {
      folders.push({ name: entry.name, ...(await readFolder(entry.id, depth - 1)) });
    }
  }
  return { files: entries.filter(({ mimeType }) => mimeType !== FOLDER), folders };
}

const download = ({ id }) => drive(`/${encodeURIComponent(id)}`, { alt: 'media' });

/** 실제로 빌드해 보고, 실패하면 공개해도 되는 이유만 돌려준다. */
async function buildProblem() {
  const { failed, output } = await new Promise((done) => {
    execFile(process.execPath, [astro, 'build'], { env: { ...process.env, NO_COLOR: '1' }, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => done({ failed: Boolean(error), output: stdout + stderr }));
  });
  if (!failed) return '';
  const fields = FIELDS.filter((field) => new RegExp(`^\\s*(?:\\*\\*)?${field}\\b`, 'm').test(output));
  return fields.length ? `항목 확인 필요: ${fields.join(', ')}` : '사이트 빌드 실패';
}

/** 글 하나를 가져온다. 문제가 있으면 이 글이 만든 파일만 되돌리고 오류를 던진다. */
async function importPost(file, folder) {
  const text = await download(file);
  const frontMatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text.toString('utf8'))?.[1] ?? '';
  const publishDate = /^publishDate:\s*["']?(\d{4}-\d{2}-\d{2})["']?\s*$/m.exec(frontMatter)?.[1];
  if (publishDate !== file.name.slice(0, 10)) throw new Error('파일 이름의 날짜와 publishDate 가 다르거나 publishDate 가 없음');

  const nearby = [folder, ...folder.folders.filter(({ name }) => name === 'images')].flatMap(({ files }) => files);
  const pending = new Map([[join(POSTS, file.name), text]]);
  for (const name of new Set([...text.toString('utf8').matchAll(IMAGE_LINK)].map((match) => match[1]))) {
    if (!IMAGE_NAME.test(name)) throw new Error('그림 이름에 쓸 수 없는 글자가 있음');
    const path = join(POSTS, 'images', name);
    const found = nearby.filter((entry) => entry.name === name);
    if (found.length > 1) throw new Error(`같은 이름의 그림이 여러 개: ${name}`);
    if (!found.length) {
      if (existsSync(path)) continue;
      throw new Error(`그림이 폴더에 없음: ${name}`);
    }
    const image = await download(found[0]);
    if (!existsSync(path)) pending.set(path, image);
    else if (!image.equals(await readFile(path))) throw new Error(`이미 쓰는 그림과 이름이 겹침: ${name}`);
  }

  await mkdir(join(POSTS, 'images'), { recursive: true });
  let problem = '파일 저장 실패';
  try {
    for (const [path, body] of pending) await writeFile(path, body);
    problem = await buildProblem();
  } finally {
    if (problem) for (const path of pending.keys()) await rm(path, { force: true });
  }
  if (problem) throw new Error(problem);
}

async function main() {
  if (!DRIVE_FOLDER_ID || !DRIVE_TOKEN) throw new Error('DRIVE_FOLDER_ID 와 DRIVE_TOKEN 이 필요함');
  // 공유가 안 된 폴더는 빈 목록이 아니라 오류로 알린다.
  await drive(`/${encodeURIComponent(DRIVE_FOLDER_ID)}`, { fields: 'id' });
  const root = await readFolder(DRIVE_FOLDER_ID);
  const found = [root, ...root.folders].flatMap((folder) => folder.files.map((file) => ({ file, folder })));
  const posts = found.filter(({ file }) => POST_NAME.test(file.name));
  const misnamed = found.filter(({ file }) => !POST_NAME.test(file.name) && !IMAGE_NAME.test(file.name)).length;
  const limit = today();
  const due = posts.filter(({ file }) => file.name.slice(0, 10) <= limit && !existsSync(join(POSTS, file.name)))
    .sort((a, b) => a.file.name.localeCompare(b.file.name));

  const waiting = posts.filter(({ file }) => file.name.slice(0, 10) > limit).length;
  console.log(`발행할 글 ${due.length}개, 발행일을 기다리는 글 ${waiting}개`);
  if (misnamed) console.log(`::warning::이름 형식이 YYYY-MM-DD-영문이름.md 가 아니어서 건너뛴 파일 ${misnamed}개`);

  for (const { file, folder } of due) {
    try {
      if (due.filter((other) => other.file.name === file.name).length > 1) throw new Error('같은 이름의 글이 여러 개');
      await importPost(file, folder);
      console.log(`가져옴: ${file.name}`);
    } catch (error) {
      console.log(`::error::${file.name} 건너뜀 - ${error.message}`);
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.log(`::error::드라이브에서 글을 가져오지 못함 - ${error.message}`);
  process.exitCode = 1;
});
