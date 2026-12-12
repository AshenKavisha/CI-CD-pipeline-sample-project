
const sanitizeHtml = require('sanitize-html');
const postcss = require('postcss');
const valueParser = require('postcss-value-parser');

const allowedTags = [
  'body','code',
'pre',
  'main', 'section', 'article',
  'header', 'footer', 'div', 'span',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'button', 'ul', 'ol', 'li',
  'strong', 'em', 'b', 'i', 'br', 'hr',
];

const allowedAttributes = {
  '*': ['class', 'id', 'style', 'title'],
};

const allowedFunctions = new Set([
  'rgb', 'rgba', 'hsl', 'hsla',
  'calc', 'min', 'max', 'clamp',
  'linear-gradient', 'radial-gradient',
  'translate', 'translatex', 'translatey',
  'rotate', 'scale', 'skew',
  'repeat', 'minmax',
]);

function validateCss(css, inline = false) {
  if (/[<>\\@]/.test(css)) {
    throw new Error('Unsupported CSS syntax.');
  }

  const root = postcss.parse(
    inline ? `element { ${css} }` : css
  );

  root.walkAtRules(() => {
    throw new Error('CSS at-rules are not allowed.');
  });

  root.walkDecls((declaration) => {
    const property = declaration.prop.toLowerCase();

    if (
      property.startsWith('--') ||
      property === 'behavior' ||
      property === '-moz-binding'
    ) {
      throw new Error('Unsupported CSS property.');
    }

    valueParser(declaration.value).walk((node) => {
      if (
        node.type === 'function' &&
        !allowedFunctions.has(node.value.toLowerCase())
      ) {
        throw new Error(
          `Unsupported CSS function: ${node.value}`
        );
      }
    });
  });

  if (inline) {
    if (
      root.nodes.length !== 1 ||
      root.first.type !== 'rule' ||
      root.first.selector !== 'element' ||
      root.first.nodes.some(
        node => !['decl', 'comment'].includes(node.type)
      )
    ) {
      throw new Error('Invalid inline CSS.');
    }
  }

  return css;
}

function validateWebsite(html, css) {
  if (
    typeof html !== 'string' ||
    typeof css !== 'string'
  ) {
    throw new Error('HTML and CSS must be strings.');
  }

  if (
    Buffer.byteLength(html, 'utf8') > 100000 ||
    Buffer.byteLength(css, 'utf8') > 50000
  ) {
    throw new Error('Website exceeds the allowed size.');
  }

  validateCss(css);

  const cleanHtml = sanitizeHtml(html, {
    allowedTags,
    allowedAttributes,
    allowedSchemes: [],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',

    transformTags: {
      '*': (tagName, attribs) => {
        if (!allowedTags.includes(tagName)) {
          throw new Error(
            `Unsupported HTML element: ${tagName}`
          );
        }

        for (const attribute of Object.keys(attribs)) {
          if (!allowedAttributes['*'].includes(attribute)) {
            throw new Error(
              `Unsupported HTML attribute: ${attribute}`
            );
          }
        }

        if (attribs.style) {
          validateCss(attribs.style, true);
        }

        return { tagName, attribs };
      },
    },
  });

  return {
    html: cleanHtml,
    css,
  };
}

module.exports = validateWebsite;
