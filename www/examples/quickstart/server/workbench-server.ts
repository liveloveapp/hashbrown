import { resolve } from 'node:path';
import { createWorkbenchAppFromEnv, workbenchPort } from './workbench-env';

const app = createWorkbenchAppFromEnv(process.env, {
  staticDirectory: resolve('dist/docs-workbench/browser'),
});
const port = workbenchPort(process.env['WORKBENCH_PORT']);
app.listen(port, '127.0.0.1', () =>
  console.log(
    `Workbench at http://127.0.0.1:${port}/react.html and /angular.html`,
  ),
);
