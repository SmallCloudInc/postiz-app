// Stands in for the desk's save (SMA-79's POST /compose, not built yet): calls
// the real ReviewsService.saveComposeCard from this branch's backend build,
// after the post itself was saved, queued or published through the API.
// Usage: node driver.js saveComposeCard <orgId> <postId> <nominal slot ISO>
const { NestFactory } = require('@nestjs/core');
const { Module } = require('@nestjs/common');
const dist = '../../../apps/backend/dist/libraries/nestjs-libraries/src';
const { DatabaseModule } = require(`${dist}/database/prisma/database.module`);
const { getTemporalModule } = require(`${dist}/temporal/temporal.module`);
const {
  ReviewsService,
} = require(`${dist}/database/prisma/reviews/reviews.service`);

class DriverModule {}
Module({ imports: [DatabaseModule, getTemporalModule(false)] })(DriverModule);

(async () => {
  const app = await NestFactory.createApplicationContext(DriverModule, {
    logger: ['error'],
  });
  const [method, orgId, postId, slot] = process.argv.slice(2);
  try {
    const out = await app
      .get(ReviewsService)
      [method](orgId, postId, new Date(slot));
    console.log(JSON.stringify(out));
  } catch (e) {
    console.log(`${method} refused: ${e.status || ''} ${e.message}`);
  }
  await app.close();
  process.exit(0);
})();
