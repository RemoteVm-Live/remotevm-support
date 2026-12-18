// Node unit-test compatibility shim. Production and Miniflare runtime tests use
// the real `cloudflare:workers` module provided by workerd.
export class DurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}
