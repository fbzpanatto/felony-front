const root = '/home/fbzpanatto/Documents/Repositorios/game3d_v2';
const jasmineCore = require(root + '/node_modules/jasmine-core');
const jasmine = jasmineCore.core(jasmineCore);
const env = jasmine.getEnv();
Object.assign(globalThis, jasmineCore.interface(jasmine, env));
let passed = 0, failed = 0, skipped = 0;
env.addReporter({
  specDone(result) {
    if (result.status === 'passed') passed++;
    else if (result.status === 'failed') {
      failed++;
      for (const error of result.failedExpectations) console.error(result.fullName, error.message);
    } else skipped++;
  },
  jasmineDone(result) {
    for (const error of result.failedExpectations) console.error(error.message);
    console.log(JSON.stringify({ passed, failed, skipped, overallStatus: result.overallStatus }));
    process.exitCode = Number(result.overallStatus !== 'passed');
  },
});
for (const file of process.argv.slice(2)) require(file);
env.execute();
