import { productionChecks } from '../apps/api/src/production';

const checks = productionChecks();
for (const check of checks)
  console.log(
    `${check.pass ? 'PASS' : 'FAIL'} ${check.id}: ${check.description}`,
  );
if (checks.some((check) => !check.pass)) process.exitCode = 1;
