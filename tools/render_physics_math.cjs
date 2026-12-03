const fs = require('node:fs');
const katex = require('./vendor/katex/katex.cjs');

const expressions = JSON.parse(fs.readFileSync(0, 'utf8'));
const rendered = expressions.map(expression => {
  try {
    return katex.renderToString(expression, {output:'mathml', strict:'ignore'});
  } catch (error) {
    throw new Error('Invalid formula: ' + expression, {cause:error});
  }
});
process.stdout.write(JSON.stringify(rendered));
