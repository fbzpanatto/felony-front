import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const workspaceRequire = createRequire('/home/fbzpanatto/Documents/Repositorios/game3d_v2/package.json');
const jasmineCore = workspaceRequire('jasmine-core');
const jasmine = jasmineCore.core(jasmineCore);
const env = jasmine.getEnv();
Object.assign(globalThis,jasmineCore.interface(jasmine,env));
let passed=0,failed=0,skipped=0;
env.addReporter({
  specDone(outcome) {
    if(outcome.status==='passed') passed++;
    else if(outcome.status==='failed') {
      failed++;
      for(const error of outcome.failedExpectations) console.error(outcome.fullName,error.message,error.stack);
    } else skipped++;
  },
  jasmineDone(outcome) {
    for(const error of outcome.failedExpectations) console.error(error.message);
    console.log(JSON.stringify({passed,failed,skipped,overallStatus:outcome.overallStatus}));
    process.exitCode=Number(outcome.overallStatus!=='passed');
  },
});
for(const filename of process.argv.slice(2)) await import(pathToFileURL(filename));
await env.execute();
