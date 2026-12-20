// One JSON shape for every model sent by the API: `id` instead of `_id`,
// no `__v`, and never a password hash or token hash, even if one was selected.
const ALWAYS_HIDDEN = ['__v', 'password', 'tokenHash'];

export default function toJsonPlugin(schema, { hide = [] } = {}) {
  const hidden = ALWAYS_HIDDEN.concat(hide);
  schema.set('toJSON', {
    virtuals: false,
    transform: function cleanOutput(doc, ret) {
      ret.id = String(ret._id);
      delete ret._id;
      for (const key of hidden) delete ret[key];
      return ret;
    }
  });
}
