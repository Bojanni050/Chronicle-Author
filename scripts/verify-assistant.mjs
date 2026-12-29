import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.CHRONICLE_URL || 'http://127.0.0.1:5175';
const executablePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const skipModelDownload = process.env.SKIP_MODEL_DOWNLOAD === '1';
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
if (process.env.DISABLE_WEBGPU === '1') {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined });
  });
}
const errors = [];
const modelRequests = [];
const summary = {};

page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error' && !message.text().includes('[W:onnxruntime')) errors.push(message.text());
});
page.on('request', request => {
  const url = request.url();
  if (/huggingface|onnxruntime|transformers/i.test(url)) {
    modelRequests.push({ method: request.method(), url });
  }
});

async function openEditorialDesk() {
  const dismiss = page.getByRole('button', { name: 'Dismiss', exact: true });
  if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
  await page.getByRole('button', { name: 'Editorial desk', exact: true }).click();
  await page.locator('.assistant-panel').waitFor();
}

async function currentChapterCommentCount() {
  const button = page.getByRole('button', { name: /Comments/ }).first();
  await button.waitFor();
  const text = await button.innerText();
  const match = text.match(/(\d+)\s*$/);
  return match ? Number(match[1]) : 0;
}

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  await openEditorialDesk();
  await page.getByText('Open the editorial desk', { exact: true }).waitFor();
  assert.equal(modelRequests.length, 0, 'No model request may occur before opt-in');

  await page.getByRole('button', { name: 'Enable editorial tools', exact: true }).click();
  await page.locator('#assistant-query').fill('rabbit');
  await page.getByRole('button', { name: 'Search manuscript', exact: true }).click();
  await page.locator('.assistant-result-card').first().waitFor({ timeout: 15000 });
  summary.lexicalResults = await page.locator('.assistant-result-card').count();
  assert(summary.lexicalResults > 0);
  assert.equal(modelRequests.length, 0, 'Deterministic search must not download a model');

  const editorHtmlBefore = await page.locator('.wysiwyg-content').innerHTML();
  await page.locator('.assistant-result-card .assistant-source-link').first().click();
  await page.waitForTimeout(650);
  summary.sourceOverlays = await page.locator('.assistant-source-range-overlay').count();
  assert(summary.sourceOverlays > 0, 'Source navigation should show a temporary range overlay');
  assert.equal(await page.locator('.wysiwyg-content').innerHTML(), editorHtmlBefore, 'Source navigation must not mutate chapter HTML');

  await page.getByRole('tab', { name: /Story Check/ }).click();
  await page.getByRole('button', { name: 'Run Story Check', exact: true }).click();
  await page.waitForTimeout(1200);
  summary.storyIssues = await page.locator('.assistant-issue-card').count();
  summary.storyEmpty = await page.getByText('No issues found with the enabled deterministic rules.', { exact: true }).isVisible().catch(() => false);
  assert(summary.storyIssues > 0 || summary.storyEmpty, 'Story Check should return a report or an explicit empty state');

  await page.getByTestId('threads-tab').click();
  await page.locator('#assistant-absence-threshold').fill('1');
  await page.getByTestId('run-threads').click();
  await page.getByTestId('thread-finding').first().waitFor({ timeout: 15000 });
  summary.threadFindings = await page.getByTestId('thread-finding').count();
  assert(summary.threadFindings > 0, 'Threads should return an evidence-backed candidate for the sample manuscript');

  const commentCountBeforeDismiss = await currentChapterCommentCount();
  const editorHtmlBeforeDismiss = await page.locator('.wysiwyg-content').innerHTML();
  await page.getByTestId('thread-finding').first().getByTestId('dismiss-thread').click();
  summary.threadAfterDismiss = await page.getByTestId('thread-finding').count();
  assert.equal(summary.threadAfterDismiss, summary.threadFindings - 1);
  assert.equal(await page.locator('.wysiwyg-content').innerHTML(), editorHtmlBeforeDismiss, 'Dismissing a thread must not mutate chapter HTML');
  assert.equal(await currentChapterCommentCount(), commentCountBeforeDismiss, 'Dismissing a thread must not create a comment');

  await page.getByTestId('run-threads').click();
  await page.getByTestId('thread-finding').first().waitFor({ timeout: 15000 });
  const threadCard = page.getByTestId('thread-finding').first();
  const editorHtmlBeforeThreadSource = await page.locator('.wysiwyg-content').innerHTML();
  const editorTextBeforeThreadSource = await page.locator('.wysiwyg-content')
    .evaluate(element => (element.textContent || '').replace(/\s+/g, ' ').trim());
  await threadCard.locator('.assistant-source-link').first().click();
  await page.waitForTimeout(650);
  summary.threadSourceOverlays = await page.locator('.assistant-source-range-overlay').count();
  assert(summary.threadSourceOverlays > 0, 'Thread source navigation should show a temporary overlay');
  assert.equal(await page.locator('.wysiwyg-content').innerHTML(), editorHtmlBeforeThreadSource, 'Thread source navigation must not mutate chapter HTML');

  const commentCountBeforeCreate = await currentChapterCommentCount();
  await page.getByTestId('make-thread-comment').first().click();
  await page.waitForTimeout(500);
  summary.threadCommentCreated = (await page.getByTestId('make-thread-comment').first().innerText()).includes('Comment created');
  assert(summary.threadCommentCreated, 'The explicit thread action should create a comment');
  assert.equal(
    await page.locator('.wysiwyg-content').evaluate(element => (element.textContent || '').replace(/\s+/g, ' ').trim()),
    editorTextBeforeThreadSource,
    'Creating a thread comment must preserve readable manuscript text'
  );
  summary.threadHighlightCount = await page.locator('mark[data-comment-id^="assistant-thread-"]').count();
  assert(summary.threadHighlightCount > 0, 'The explicit comment action should create a source highlight');
  const commentCountAfterCreate = await currentChapterCommentCount();
  assert.equal(commentCountAfterCreate, commentCountBeforeCreate + 1, 'Exactly one Chronicle comment should be added');
  summary.threadCommentCount = commentCountAfterCreate;

  await page.getByTestId('run-threads').click();
  await page.getByTestId('thread-finding').first().waitFor({ timeout: 15000 });
  const duplicateButton = page.getByTestId('make-thread-comment').first();
  assert(await duplicateButton.isDisabled(), 'An existing thread comment should disable duplicate creation');
  await duplicateButton.evaluate(button => {
    button.disabled = false;
    button.click();
  });
  await page.waitForTimeout(350);
  assert.equal(await currentChapterCommentCount(), commentCountAfterCreate, 'A repeated action must not duplicate the comment');
  summary.duplicateCommentPrevented = true;

  await page.getByRole('button', { name: /Comments/ }).first().click();
  await page.locator('.comments-sidebar-drawer').waitFor();
  summary.threadCommentVisible = (await page.locator('.comment-card').allTextContents())
    .some(text => text.includes('Review possible character absence'));
  assert(summary.threadCommentVisible, 'The created note should be visible in the existing Comments sidebar');
  const latestComment = page.locator('.comment-card').last();
  await latestComment.getByTitle('Jump to Highlight', { exact: true }).click();
  await page.waitForTimeout(120);
  summary.threadJumpWorks = await page.locator('mark[data-comment-id^="assistant-thread-"]').first()
    .evaluate(mark => mark.classList.contains('comment-highlight-pulse'));
  assert(summary.threadJumpWorks, 'The created comment should jump to its highlight');
  await page.locator('.comments-sidebar-drawer').getByRole('button', { name: 'Close', exact: true }).click();
  await openEditorialDesk();

  await page.getByRole('tab', { name: /Codex/ }).click();
  await page.getByRole('button', { name: 'Find codex suggestions', exact: true }).click();
  await page.waitForTimeout(1200);
  summary.codexSuggestions = await page.locator('.assistant-suggestion-card').count();
  if (summary.codexSuggestions > 0) {
    const beforeReject = await page.locator('.wysiwyg-content').innerHTML();
    await page.locator('.assistant-suggestion-card').first().getByRole('button', { name: 'Reject', exact: true }).click();
    assert.equal(await page.locator('.wysiwyg-content').innerHTML(), beforeReject, 'Rejecting a suggestion must not mutate the manuscript');
    summary.afterReject = await page.locator('.assistant-suggestion-card').count();
    assert.equal(summary.afterReject, summary.codexSuggestions - 1);

    if (summary.afterReject > 0) {
      await page.locator('.assistant-suggestion-card').first().getByRole('button', { name: 'Accept', exact: true }).click();
      await page.waitForTimeout(500);
      summary.acceptError = await page.locator('.assistant-error-message').allTextContents();
      assert.equal(summary.acceptError.length, 0, `Accepting a suggestion failed: ${summary.acceptError.join(', ')}`);
      summary.afterAccept = await page.locator('.assistant-suggestion-card').count();
      assert.equal(summary.afterAccept, summary.afterReject - 1);
    }
  }

  await page.waitForTimeout(1900);
  summary.overlaysAfterWorkflow = await page.locator('.assistant-source-range-overlay').count();
  assert.equal(summary.overlaysAfterWorkflow, 0, 'Temporary source overlays should be removed after the workflow');
  await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-assistant-panel.png', fullPage: true });

  await page.getByRole('tab', { name: /Search/ }).click();
  await page.getByRole('button', { name: 'Disable AI tools', exact: true }).click();
  await page.getByText('Open the editorial desk', { exact: true }).waitFor();
  summary.disableReturnsToOnboarding = true;
  await page.getByRole('button', { name: 'Enable editorial tools', exact: true }).click();
  await page.locator('#assistant-query').waitFor();
  summary.resultsAfterReenable = await page.locator('.assistant-result-card').count();
  assert.equal(summary.resultsAfterReenable, 0, 'Disabling AI must clear session search results');
  await page.getByRole('tab', { name: /Story Check/ }).click();
  summary.issuesAfterReenable = await page.locator('.assistant-issue-card').count();
  assert.equal(summary.issuesAfterReenable, 0, 'Disabling AI must clear Story Check results');
  await page.getByRole('tab', { name: /Codex/ }).click();
  summary.suggestionsAfterReenable = await page.locator('.assistant-suggestion-card').count();
  assert.equal(summary.suggestionsAfterReenable, 0, 'Disabling AI must clear codex suggestions');
  await page.getByTestId('threads-tab').click();
  summary.threadsAfterReenable = await page.getByTestId('thread-finding').count();
  assert.equal(summary.threadsAfterReenable, 0, 'Disabling AI must clear thread findings');
  await page.getByRole('tab', { name: /Search/ }).click();

  if (!skipModelDownload) {
    await page.getByRole('tab', { name: /Search/ }).click();
    await page.getByRole('button', { name: /Download & enable semantic search/ }).click();
    await page.waitForFunction(() => {
      const ready = document.querySelector('.assistant-model-card-header')?.textContent?.includes('Semantic model ready');
      const error = document.querySelector('.assistant-error-message')?.textContent;
      return Boolean(ready || error);
    }, null, { timeout: 240000 });
    const modelErrors = await page.locator('.assistant-error-message').allTextContents();
    assert.equal(modelErrors.length, 0, `Model loading failed: ${modelErrors.join(', ')}`);
    await page.locator('.assistant-model-card-header').getByText('Semantic model ready', { exact: true }).waitFor({ timeout: 1000 });
    summary.modelStatus = await page.locator('.assistant-model-card-header').innerText();

    await page.locator('#assistant-query').fill('rabbit');
    await page.getByRole('button', { name: 'Search manuscript', exact: true }).click();
    await page.locator('.assistant-result-card header span[title="Semantic score"]').first().waitFor({ timeout: 120000 });
    summary.semanticResults = await page.locator('.assistant-result-card').count();
    assert(summary.semanticResults > 0);
    assert(modelRequests.length > 0, 'The explicit model opt-in should download model files');
    assert(modelRequests.every(request => request.method === 'GET'), 'Model downloads must be GET requests');
    assert(modelRequests.every(request => !request.url.includes('rabbit')), 'Manuscript queries must not appear in model URLs');

    const cacheCounts = await page.evaluate(async () => {
      const cache = await caches.open('transformers-cache');
      const keys = await cache.keys();
      const databases = await indexedDB.databases();
      return {
        modelFiles: keys.length,
        assistantDb: databases.some(database => database.name === 'chronicle_assistant_index_db'),
      };
    });
    summary.cacheCounts = cacheCounts;
    assert(cacheCounts.modelFiles > 0);
    assert(cacheCounts.assistantDb);

    if (process.env.SKIP_OFFLINE !== '1') {
      await page.evaluate(async () => {
        const engine = await import('/src/services/assistant/localEmbeddingEngine.ts');
        await engine.unloadLocalEmbeddingModel();
      });
      await context.setOffline(true);
      try {
        summary.offline = await page.evaluate(async () => {
          const engine = await import('/src/services/assistant/localEmbeddingEngine.ts');
          const status = await engine.ensureLocalEmbeddingModel('Xenova/multilingual-e5-small', { allowDownload: false });
          const vectors = await engine.embedTexts(['query: rabbit'], 'query', { allowDownload: false });
          return { device: status.device, dimensions: vectors[0]?.length || 0 };
        });
        assert.equal(summary.offline.dimensions, 384);
        if (process.env.EXPECT_DEVICE) assert.equal(summary.offline.device, process.env.EXPECT_DEVICE);
      } finally {
        await context.setOffline(false);
      }
    }
  }

  summary.modelRequestCount = modelRequests.length;
  summary.errors = errors;
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, summary }, null, 2));
} catch (error) {
  summary.errors = errors;
  summary.modelRequests = modelRequests;
  console.error(JSON.stringify({ ok: false, summary, error: error instanceof Error ? error.stack : String(error) }, null, 2));
  await page.screenshot({ path: 'C:/Users/bojan/AppData/Local/Temp/chronicle-assistant-failure.png', fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
