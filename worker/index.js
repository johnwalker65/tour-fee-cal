import {sweep} from '../functions/api/_checkin.js';

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(sweep(env)); }
};
