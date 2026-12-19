const { open } = require('./lib');
(async () => {
  const T = await open();
  await T.wait(800); await T.shot('00-title-a');
  await T.press(); await T.wait(300); await T.shot('00-title-b');
  console.log('screen', await T.screen(), 'errors', T.errors, T.logs.slice(0, 5));
  await T.close();
})();
