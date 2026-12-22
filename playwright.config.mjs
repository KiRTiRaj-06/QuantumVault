import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
process.env.QV_TEST_SETUP??=resolve('tmp','e2e-'+randomUUID());

export default {
  testDir:'./tests', testMatch:/.*\.spec\.mjs/, timeout:75000, workers:1,
  use:{baseURL:'http://127.0.0.1:14318',channel:process.env.QV_BROWSER||'msedge',viewport:{width:1440,height:900}},
  webServer:{command:'node src/server.mjs',url:'http://127.0.0.1:14318',env:{PORT:'14318',QV_DB:':memory:',QV_SETUP_DIR:process.env.QV_TEST_SETUP,QV_LAB_DIR:'tmp/e2e-tsa'}}
};
