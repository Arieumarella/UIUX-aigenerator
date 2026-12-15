// Routing check: each app-builder job must receive only its own skill scopes.
// Run: npm run check:skills
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-skills-'));
process.env.KF_DATA_DIR = DATA_DIR;

const { composeSystemPrompt } = await import('../server/services/skillEngine.js');
const { seedDefaultSkills } = await import('../server/services/bootstrap.js');

seedDefaultSkills();

const prompt = (jobType: string) => composeSystemPrompt(jobType, undefined, undefined, {});

const cases = [
  {
    job: 'extract_app_spec',
    must: ['Application Spec Contract'],
    mustNot: ['Schema & Migration Safety', 'API Contract & Validation', 'Deployment Contract', 'Frontend Data Wiring'],
  },
  {
    job: 'gen_app_db',
    must: ['Schema & Migration Safety', 'Seed Data Quality', 'Generated File Hygiene'],
    mustNot: ['API Contract & Validation', 'Frontend Data Wiring', 'Deployment Contract'],
  },
  {
    job: 'gen_app_api',
    must: ['API Contract & Validation', 'Auth & Session Hardening', 'Ownership & Injection Safety', 'Observability & Operability'],
    mustNot: ['Schema & Migration Safety', 'Frontend Data Wiring', 'Deployment Contract'],
  },
  {
    job: 'gen_app_client',
    must: ['Frontend Data Wiring', 'Generated File Hygiene', 'Anti-Slop'],
    mustNot: ['Schema & Migration Safety', 'Auth & Session Hardening', 'Deployment Contract'],
  },
  {
    job: 'gen_app_infra',
    must: ['Deployment Contract', 'Observability & Operability', 'Generated File Hygiene'],
    mustNot: ['Frontend Data Wiring', 'API Contract & Validation'],
  },
  {
    job: 'generate_screen',
    must: ['Design System Guard'],
    mustNot: [
      'Application Spec Contract',
      'Schema & Migration Safety',
      'API Contract & Validation',
      'Frontend Data Wiring',
      'Deployment Contract',
      'Observability & Operability',
    ],
  },
  {
    job: 'compile_code',
    must: ['Multi-Framework Code Compiler'],
    mustNot: ['Application Spec Contract', 'Deployment Contract', 'Frontend Data Wiring'],
  },
];

for (const c of cases) {
  const text = prompt(c.job);
  for (const needle of c.must) {
    assert.ok(text.includes(needle), `${c.job}: missing skill "${needle}"`);
  }
  for (const needle of c.mustNot) {
    assert.ok(!text.includes(needle), `${c.job}: leaked skill "${needle}"`);
  }
}

// Fast mode keeps specialist skills but drops core design ones for a backend job.
const fastBackend = composeSystemPrompt('gen_app_api', undefined, undefined, { fastMode: true });
assert.ok(fastBackend.includes('API Contract & Validation'), 'fast mode keeps backend skills');
assert.ok(!fastBackend.includes('Anti-Slop'), 'fast mode drops core design skills');

// Windows keeps the sqlite handle open, so the temp data dir is left for the OS to clean.
console.log('check-skill-routing: OK');
