// 글 파일을 바꿔 가며 실제로 빌드한다. 경우마다 사본을 쓰므로 동시에 실행해도 섞이지 않는다.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { after, describe, test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const tmp = join(root, '.test-tmp');
const astro = join(root, 'node_modules', 'astro', 'bin', 'astro.mjs');

const day = (offset) => new Date(Date.now() + (9 + 24 * offset) * 3600_000).toISOString().slice(0, 10);
const post = (title, publishDate, drop, extra = []) =>
  `---\n${[
    `title: "${title}"`,
    `publishDate: ${publishDate}`,
    'tags: ["시험"]',
    'sourceIds: ["S-0001"]',
    'summary: "요약"',
    ...extra,
  ].filter((line) => !drop || !line.startsWith(drop)).join('\n')}\n---\n\n본문 ${title}\n`;

async function build(posts, env = {}) {
  await mkdir(tmp, { recursive: true });
  const dir = await mkdtemp(join(tmp, 'case-'));
  for (const name of ['package.json', 'astro.config.mjs', 'src']) await cp(join(root, name), join(dir, name), { recursive: true });
  await rm(join(dir, 'src/content/posts'), { recursive: true });
  await mkdir(join(dir, 'src/content/posts'));
  for (const [name, text] of Object.entries(posts)) await writeFile(join(dir, 'src/content/posts', `${name}.md`), text);
  const { code, output } = await new Promise((done) => {
    execFile(process.execPath, [astro, 'build'], { cwd: dir, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1', ...env } },
      (error, stdout, stderr) => done({ code: error ? error.code : 0, output: stdout + stderr }));
  });
  const has = (path) => access(join(dir, 'dist', path)).then(() => true, () => false);
  const page = (path) => readFile(join(dir, 'dist', path, 'index.html'), 'utf8');
  return { code, output, has, page, index: () => page('') };
}

after(() => rm(tmp, { recursive: true, force: true }));

describe('빌드', { concurrency: 3 }, () => {
  const pair = { now: post('오늘글', day(0)), later: post('내일글', day(1)) };

  test('오늘 글만 나온다', async () => {
    const result = await build(pair);
    assert.equal(result.code, 0, result.output);
    assert.ok(await result.has('posts/now/index.html'));
    assert.ok(!(await result.has('posts/later/index.html')));
    const html = await result.index();
    assert.match(html, /오늘글/);
    assert.doesNotMatch(html, /내일글/);
  });

  test('다음 날 다시 빌드하면 내일 글도 나온다', async () => {
    const result = await build(pair, { BUILD_DATE: day(1) });
    assert.equal(result.code, 0, result.output);
    assert.ok(await result.has('posts/later/index.html'));
  });

  test('글이 없어도 빌드된다', async () => {
    const result = await build({});
    assert.equal(result.code, 0, result.output);
  });

  for (const field of ['title', 'publishDate', 'tags', 'sourceIds', 'summary']) {
    test(`${field} 가 없으면 실패한다`, async () => {
      const result = await build({ bad: post('글', day(0), field) });
      assert.notEqual(result.code, 0);
      assert.match(result.output, new RegExp(field));
    });
  }

  test('카테고리 페이지에는 그 카테고리의 발행된 글만 나온다', async () => {
    const result = await build({
      security: post('보안글', day(0), undefined, ['category: "보안"']),
      vision: post('비전글', day(0), undefined, ['category: "컴퓨터 비전"']),
      later: post('내일글', day(1), undefined, ['category: "데이터 분석"']),
      none: post('미분류글', day(0)),
    });
    assert.equal(result.code, 0, result.output);
    const home = await result.index();
    for (const title of ['보안글', '비전글', '미분류글']) assert.match(home, new RegExp(title));
    assert.match(home, /href="\/categories\/security\/"/);
    assert.doesNotMatch(home, /데이터 분석/);
    const page = await result.page('categories/security');
    assert.match(page, /보안글/);
    assert.doesNotMatch(page, /비전글|미분류글|내일글/);
    assert.match(await result.page('posts/security'), /href="\/categories\/security\/"/);
    assert.doesNotMatch(await result.page('posts/none'), /\/categories\//);
    assert.ok(!(await result.has('categories/data-analysis/index.html')));
  });

  test('목록에 없는 카테고리면 실패한다', async () => {
    const result = await build({ bad: post('글', day(0), undefined, ['category: "없는 카테고리"']) });
    assert.notEqual(result.code, 0);
    assert.match(result.output, /category/);
  });

  test('없는 날짜면 실패한다', async () => {
    const result = await build({ bad: post('글', '"2026-02-30"') });
    assert.notEqual(result.code, 0);
    assert.match(result.output, /publishDate/);
  });
});
