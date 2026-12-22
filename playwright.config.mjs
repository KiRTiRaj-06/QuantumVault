export default {
  testDir:'./tests', testMatch:/.*\.spec\.mjs/, timeout:45000,
  use:{baseURL:'http://127.0.0.1:14318',channel:process.env.QV_BROWSER||'msedge',viewport:{width:1440,height:900}},
  webServer:{command:'node src/server.mjs',url:'http://127.0.0.1:14318',env:{PORT:'14318',QV_DB:':memory:'}}
};

