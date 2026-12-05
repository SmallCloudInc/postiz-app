// Calls the real PostsService from the orchestrator build, as the publish
// path does: updatePost (the post workflow's confirmed publish),
// updateReleaseId (a 'missing' release connected later) and sendReviewStats.
// Usage: node driver.js <method> <args...>
const { NestFactory } = require('@nestjs/core');
const { Module } = require('@nestjs/common');
const dist = '../../../apps/orchestrator/dist/libraries/nestjs-libraries/src';
const { DatabaseModule } = require(`${dist}/database/prisma/database.module`);
const { getTemporalModule } = require(`${dist}/temporal/temporal.module`);
const { PostsService } = require(`${dist}/database/prisma/posts/posts.service`);

class DriverModule {}
Module({ imports: [DatabaseModule, getTemporalModule(false)] })(DriverModule);

(async () => {
  const app = await NestFactory.createApplicationContext(DriverModule, {
    logger: ['error'],
  });
  const [method, ...args] = process.argv.slice(2);
  try {
    const out = await app.get(PostsService)[method](...args);
    console.log(`${method} ok`, out && out.id ? `(post ${out.id})` : '');
  } catch (e) {
    console.log(`${method} threw: ${e.message}`);
  }
  await app.close();
  process.exit(0);
})();
