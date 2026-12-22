import {createPrivateKey, privateDecrypt, constants} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';

const [filename, project, environment, service] = process.argv.slice(2);
if (!filename || !project || !environment || !service || !process.env.RAILWAY_TOKEN) {
  throw new Error('Provide a private key, the new Railway project, environment, service, and a scoped project token');
}
const key = createPrivateKey(readFileSync(filename));
async function railway(query, variables) {
  const response = await fetch('https://backboard.railway.com/graphql/v2', {
    method: 'POST',
    headers: {'Project-Access-Token': process.env.RAILWAY_TOKEN, 'Content-Type': 'application/json'},
    body: JSON.stringify({query, variables}),
    signal: AbortSignal.timeout(20_000),
  });
  const result = await response.json();
  if (!response.ok || result.errors?.length) throw new Error('Railway did not authorize the requested configuration change');
  return result.data;
}
const {projectToken} = await railway('query { projectToken { projectId environmentId } }');
if (projectToken?.projectId !== project || projectToken.environmentId !== environment) {
  throw new Error('The project token does not identify the intended migration environment');
}
console.log('Ready for the authorized snapshot key on stdin.');
const reader = createInterface({input: process.stdin, terminal: false});
const token = (await reader[Symbol.asyncIterator]().next()).value?.trim();
reader.close();
if (!/^[a-f0-9]{64}$/.test(token ?? '')) throw new Error('Invalid snapshot key');
const response = await fetch('https://pokemon-meest-shared.abiboblf.chatgpt.site/internal/migration-snapshot?settings=sealed', {
  headers: {Authorization: 'Bearer ' + token}, signal: AbortSignal.timeout(15_000),
  redirect: 'error',
});
if (!response.ok) throw new Error('Could not read sealed application settings (' + response.status + ')');
const {sealed} = await response.json();
for (const name of ['COLLECTOR_AUTH_PEPPER', 'COLLECTOR_RELAY_KEY', 'DISTRIBUTION_KEY', 'OPENAI_API_KEY']) {
  const value = privateDecrypt({key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256'}, Buffer.from(sealed[name], 'base64'));
  try {
    const result = await railway('mutation($input: VariableUpsertInput!) { variableUpsert(input: $input) }', {
      input: {
        projectId: project, environmentId: environment, serviceId: service, name, value: value.toString(), skipDeploys: true,
      },
    });
    if (!result.variableUpsert) throw new Error('Railway could not save ' + name);
    console.log('Transferred', name);
  } finally {
    value.fill(0);
  }
}
