import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.CHRONICLE_URL || 'http://127.0.0.1:5175';
const executablePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const skipModelDownload = process.env.SKIP_MODEL_DOWNLOAD === '1';
const prompt = 'Continue with a quiet conversation about the pocket watch. GW_PROMPT_7f3a';
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
const requests = [];
const summary = { mode: skipModelDownload ? 'opt-in-only' : 'real-local-generation' };

page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error' && !message.text().includes('[W:onnxruntime')) errors.push(message.text());
});
page.on('request', request => {
  const url = request.url();
  if (/huggingface|cdn-lfs|onnxruntime|transformers/i.test(url)) {
    requests.push({ url, method: request.method(), postData: request.postData() || '' });
  }
});

function normalized(value) {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function assertNoManuscriptLeak() {
  const serialized = JSON.stringify(requests);
  assert(!serialized.includes(prompt), 'The instruction must not appear in network requests');
  assert(!serialized.includes('Alice was beginning'), 'Manuscript text must not appear in network requests');
  assert(!serialized.includes(encodeURIComponent(prompt)), 'The encoded instruction must not appear in request URLs');
  assert(requests.every(request => request.method === 'GET'), 'Model/runtime requests must be GET requests');
}

async function openGhostwriter() {
  const dismiss = page.getByRole('button', { name: 'Dismiss', exact: true });
  if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
  await page.getByRole('button', { name: 'Editorial desk', exact: true }).click();
  await page.getByRole('button', { name: 'Enable editorial tools', exact: true }).click();
  await page.getByTestId('ghostwriter-tab').click();
  await page.getByTestId('ghostwriter-enable').waitFor();
}

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1400);
  await openGhostwriter();
  assert.equal(requests.length, 0, 'Opening the ghostwriter must not download a model');
  summary.defaultOptIn = true;

  await page.getByTestId('ghostwriter-enable').click();
  await page.getByTestId('ghostwriter-download').waitFor();
  assert.equal(requests.length, 0, 'Enabling the feature must not download a model');
  summary.separateFeatureOptIn = true;

  await page.getByTestId('ghostwriter-instruction').fill(prompt);
  await page.locator('.ghostwriter-payload summary').click();
  const payloadWithContext = await page.getByTestId('ghostwriter-payload').textContent();
  assert(payloadWithContext.includes(prompt));
  assert(payloadWithContext.includes('Alice was beginning'));
  summary.exactPayloadWithContext = true;

  await page.getByTestId('ghostwriter-context').uncheck();
  const payloadWithoutContext = await page.getByTestId('ghostwriter-payload').textContent();
  assert(!payloadWithoutContext.includes('Alice was beginning'));
  summary.contextCanBeExcluded = true;
  await page.getByTestId('ghostwriter-context').check();

  await page.getByTestId('ghostwriter-acknowledge').check();
  await page.getByTestId('ghostwriter-instruction').fill(`${prompt} edited`);
  assert(await page.getByTestId('ghostwriter-acknowledge').isChecked() === false, 'Editing the payload must revoke acknowledgement');
  await page.getByTestId('ghostwriter-instruction').fill(prompt);
  await page.getByTestId('ghostwriter-acknowledge').check();
  summary.exactAcknowledgement = true;

  if (skipModelDownload) {
    assert(await page.getByTestId('ghostwriter-generate').isDisabled(), 'Generation must remain disabled without model opt-in');
    assert.equal(requests.length, 0);
    summary.generationBlockedWithoutModelOptIn = true;
  } else {
    await page.getByTestId('ghostwriter-download').click();
    await page.waitForFunction(() => {
      const heading = document.querySelector('.ghostwriter-model-heading')?.textContent || '';
      const error = document.querySelector('.ghostwriter-panel .assistant-error-message')?.textContent || '';
      return heading.includes('Ghostwriter model ready') || Boolean(error);
    }, null, { timeout: 600000 });
    const modelErrors = await page.locator('.ghostwriter-panel .assistant-error-message').allTextContents();
    assert.deepEqual(modelErrors, [], `Ghostwriter model loading failed: ${modelErrors.join(', ')}`);
    await page.getByText('Ghostwriter model ready', { exact: true }).waitFor();
    summary.modelReady = true;
    summary.modelRequestCount = requests.length;
    assert(requests.length > 0, 'The explicit download should fetch model files');
    assertNoManuscriptLeak();

    const requestsAfterLoad = requests.length;
    await page.getByTestId('ghostwriter-generate').click();
    await page.waitForFunction(() => {
      const preview = document.querySelector('[data-testid="ghostwriter-preview"]');
      const error = document.querySelector('.ghostwriter-panel .assistant-error-message')?.textContent || '';
      return Boolean(preview?.value?.trim()) || Boolean(error);
    }, null, { timeout: 600000 });
    const generationErrors = await page.locator('.ghostwriter-panel .assistant-error-message').allTextContents();
    assert.deepEqual(generationErrors, [], `Ghostwriter generation failed: ${generationErrors.join(', ')}`);
    const generated = await page.getByTestId('ghostwriter-preview').inputValue();
    assert(generated.trim().length > 0);
    summary.generatedCharacters = generated.length;
    summary.generationMadeNoNetworkRequests = requests.length === requestsAfterLoad;
    assert.equal(requests.length, requestsAfterLoad, 'Local generation must not make network requests');
    assertNoManuscriptLeak();
    await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-ghostwriter-preview.png', fullPage: true });

    const edited = 'GW_BROWSER_SAFE_7f3a <safe> & sound.\n\nSecond generated paragraph.';
    await page.getByTestId('ghostwriter-preview').fill(edited);
    await page.getByRole('button', { name: 'At chapter end', exact: true }).click();
    const editorBefore = normalized(await page.locator('.wysiwyg-content').textContent());
    await page.getByTestId('ghostwriter-insert').click();
    await page.waitForFunction(() => document.querySelector('.wysiwyg-content')?.textContent?.includes('GW_BROWSER_SAFE_7f3a'));
    const editorAfter = normalized(await page.locator('.wysiwyg-content').textContent());
    assert(editorAfter.includes(editorBefore), 'Insertion must preserve the existing chapter text');
    assert(editorAfter.includes('GW_BROWSER_SAFE_7f3a <safe> & sound.'));
    assert(editorAfter.includes('Second generated paragraph.'));
    const editorHtml = await page.locator('.wysiwyg-content').innerHTML();
    assert(editorHtml.includes('&lt;safe&gt;'), 'Generated HTML-like text must be escaped');
    assert.equal(await page.locator('.wysiwyg-content safe').count(), 0);
    summary.explicitInsert = true;
    summary.readableTextPreserved = true;
    summary.generatedHtmlEscaped = true;
    await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-ghostwriter-inserted.png', fullPage: true });
  }

  await page.getByRole('button', { name: 'Disable ghostwriter', exact: true }).click();
  await page.getByTestId('ghostwriter-enable').waitFor();
  const stored = await page.evaluate(() => window.localStorage.getItem('chronicle_ghostwriter_settings_v1'));
  assert(!stored || !JSON.parse(stored).enabled, 'Disabling must clear the ghostwriter opt-in');
  summary.disableClearsOptIn = true;

  await page.getByRole('button', { name: 'Disable AI tools', exact: true }).click();
  await page.getByRole('button', { name: 'Enable editorial tools', exact: true }).click();
  await page.getByTestId('ghostwriter-tab').click();
  await page.getByTestId('ghostwriter-enable').waitFor();
  summary.globalDisableResetsGhostwriter = true;

  assertNoManuscriptLeak();
  summary.requests = requests.length;
  summary.errors = errors;
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, summary }, null, 2));
} catch (error) {
  summary.errors = errors;
  summary.requests = requests;
  console.error(JSON.stringify({ ok: false, summary, error: error instanceof Error ? error.stack : String(error) }, null, 2));
  await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-ghostwriter-failure.png', fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
