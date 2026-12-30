import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.CHRONICLE_URL || 'http://127.0.0.1:5175';
const executablePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const endpoint = 'https://ai.test/v1/chat/completions';
const apiKey = 'browser-secret-key';
const prompt = 'Continue with a quiet conversation. AI_SETTINGS_BROWSER';
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const errors = [];
const aiRequests = [];
const summary = {};

page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error' && !message.text().includes('[W:onnxruntime')) errors.push(message.text());
});

await page.route(/^https:\/\/(ai\.test|openrouter\.ai|generativelanguage\.googleapis\.com)\//, async route => {
  const request = route.request();
  const record = {
    url: request.url(),
    method: request.method(),
    headers: request.headers(),
    postData: request.postData() || '',
  };
  aiRequests.push(record);
  if (!record.url.startsWith('https://ai.test/')) {
    await route.abort();
    return;
  }
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  if (record.method === 'OPTIONS') {
    await route.fulfill({ status: 204, headers: corsHeaders, body: '' });
    return;
  }
  await route.fulfill({
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ choices: [{ message: { content: 'Remote browser continuation.' } }] }),
  });
});

async function openSettings() {
  await page.keyboard.press('Control+,');
  await page.getByTestId('settings-dialog').waitFor();
  await page.getByTestId('settings-tab-ai').click();
  await page.getByTestId('ai-settings-panel').waitFor();
}

async function closeSettings() {
  await page.keyboard.press('Escape');
  await page.getByTestId('settings-dialog').waitFor({ state: 'hidden' });
}

async function openGhostwriter() {
  const dismiss = page.getByRole('button', { name: 'Dismiss', exact: true });
  if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
  await page.getByRole('button', { name: 'Editorial desk', exact: true }).click();
  await page.getByRole('button', { name: 'Enable editorial tools', exact: true }).click();
  await page.getByTestId('ghostwriter-tab').click();
  await page.getByTestId('ghostwriter-enable').waitFor();
  await page.getByTestId('ghostwriter-enable').click();
  await page.getByTestId('ghostwriter-remote-provider').waitFor();
}

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1400);
  await openSettings();
  assert.equal(await page.getByTestId('ai-provider-local').getAttribute('aria-checked'), 'true');
  for (const provider of ['local', 'google', 'openrouter', 'custom']) {
    assert(await page.getByTestId(`ai-provider-${provider}`).isVisible(), `${provider} option must be visible`);
  }
  assert.equal(aiRequests.length, 0);
  summary.defaultLocalAndProviderOptions = true;
  await page.getByTestId('ai-provider-local').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getByTestId('ai-provider-google').getAttribute('aria-checked'), 'true');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.getByTestId('ai-provider-local').getAttribute('aria-checked'), 'true');
  summary.keyboardProviderNavigation = true;
  await page.waitForTimeout(200);
  await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-ai-settings-top.png', fullPage: true });

  await page.getByTestId('ai-provider-custom').click();
  await page.getByTestId('ai-model-input').fill('browser-test-model');
  await page.getByTestId('ai-endpoint-input').fill(endpoint);
  await page.getByTestId('ai-api-key-input').fill(apiKey);
  await page.getByTestId('ai-settings-save').click();
  assert.equal(aiRequests.length, 0, 'Saving AI settings must not contact a provider');
  const saved = await page.evaluate(() => JSON.parse(window.localStorage.getItem('chronicle_ai_provider_settings_v1') || '{}'));
  assert.equal(saved.provider, 'custom');
  assert.equal(saved.cloudOptIns.custom, false);
  assert.equal(saved.apiKeys.custom, apiKey);
  summary.saveMakesNoRequests = true;
  await closeSettings();

  await openGhostwriter();
  assert.equal(await page.getByTestId('ghostwriter-download').count(), 0);
  await page.getByTestId('ghostwriter-instruction').fill(prompt);
  await page.locator('.ghostwriter-payload summary').click();
  const initialPayload = await page.getByTestId('ghostwriter-payload').textContent();
  assert(initialPayload.includes(endpoint));
  assert(initialPayload.includes('browser-test-model'));
  assert(initialPayload.includes(prompt));
  assert(initialPayload.includes('Alice was beginning'));
  assert(!initialPayload.includes(apiKey), 'The API key must never appear in the payload preview');
  await page.getByTestId('ghostwriter-acknowledge').check();
  assert(await page.getByTestId('ghostwriter-generate').isDisabled(), 'Generation must be blocked without cloud consent');
  assert.equal(aiRequests.length, 0);
  summary.cloudConsentRequiredAndKeyHidden = true;

  await page.getByTestId('ghostwriter-ai-settings').click();
  await page.getByTestId('ai-settings-panel').waitFor();
  await page.getByTestId('ai-cloud-consent').check();
  await page.getByTestId('ai-settings-save').click();
  assert.equal(aiRequests.length, 0);
  await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-ai-settings.png', fullPage: true });
  await closeSettings();

  const acknowledgement = page.getByTestId('ghostwriter-acknowledge');
  await acknowledgement.waitFor();
  assert.equal(await acknowledgement.isChecked(), false, 'Provider changes must revoke the old acknowledgment');
  await acknowledgement.check();
  assert.equal(await page.getByTestId('ghostwriter-generate').isEnabled(), true);
  const acknowledgedPayload = await page.getByTestId('ghostwriter-payload').textContent();
  await page.getByTestId('ghostwriter-generate').click();
  await page.getByTestId('ghostwriter-preview').waitFor({ timeout: 30000 });
  assert.equal(await page.getByTestId('ghostwriter-preview').inputValue(), 'Remote browser continuation.');

  const posts = aiRequests.filter(request => request.method === 'POST');
  assert.equal(posts.length, 1, 'Exactly one remote generation POST is expected');
  const request = posts[0];
  assert.equal(request.url, endpoint);
  assert.equal(request.headers.authorization, `Bearer ${apiKey}`);
  const preview = JSON.parse(acknowledgedPayload);
  assert.equal(request.postData, preview.bodyJson, 'The POST body must exactly match the acknowledged bodyJson');
  const body = JSON.parse(request.postData);
  assert.equal(body.model, 'browser-test-model');
  assert(body.messages.some(message => message.content.includes(prompt)));
  assert(body.messages.some(message => message.content.includes('Alice was beginning')));
  assert(aiRequests.every(item => item.url.startsWith('https://ai.test/')), 'No real AI provider may be contacted');
  summary.exactRemotePayloadAndGeneration = true;
  await page.getByTestId('ghostwriter-preview').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-ai-remote-preview.png', fullPage: true });

  await page.getByTestId('ghostwriter-ai-settings').click();
  await page.getByTestId('ai-settings-panel').waitFor();
  await page.getByTestId('ai-cloud-consent').uncheck();
  await page.getByTestId('ai-settings-save').click();
  await closeSettings();
  await page.getByTestId('ghostwriter-acknowledge').check();
  assert(await page.getByTestId('ghostwriter-generate').isDisabled(), 'Revoking consent must disable generation');
  assert.equal(aiRequests.filter(item => item.method === 'POST').length, 1);
  summary.revokingConsentBlocksGeneration = true;

  summary.requests = aiRequests.length;
  summary.errors = errors;
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, summary }, null, 2));
} catch (error) {
  summary.errors = errors;
  summary.requests = aiRequests;
  console.error(JSON.stringify({ ok: false, summary, error: error instanceof Error ? error.stack : String(error) }, null, 2));
  await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-ai-settings-failure.png', fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
