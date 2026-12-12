// Basic CSS restrictions
function safeCss(css) {
  return (
    !/[<>\\@]/.test(css) &&
    !/url\s*\(|expression\s*\(/i.test(
      css.replace(/\/\*[\s\S]*?\*\//g, '')
    )
  );
}

// Basic HTML and CSS validation
export function validate(html, css) {
  if (
    typeof html !== 'string' ||
    typeof css !== 'string'
  ) {
    return 'Invalid website content.';
  }

  const doc = new DOMParser().parseFromString(
    html,
    'text/html'
  );

  const tags = new Set([
    'HTML', 'HEAD', 'BODY',
    'MAIN', 'SECTION', 'ARTICLE',
    'HEADER', 'FOOTER', 'DIV', 'SPAN',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'P', 'BUTTON', 'UL', 'OL', 'LI','CODE',
    'PRE',
    'STRONG', 'EM', 'B', 'I', 'BR', 'HR',
  ]);

  for (const element of doc.querySelectorAll('*')) {
    if (!tags.has(element.tagName)) {
      return `Unsupported element: ${element.tagName}`;
    }

    for (const attr of element.attributes) {
      if (
        !['class', 'id', 'style', 'title'].includes(
          attr.name
        )
      ) {
        return `Unsupported attribute: ${attr.name}`;
      }

      if (
        attr.name === 'style' &&
        !safeCss(attr.value)
      ) {
        return 'Unsupported inline CSS.';
      }
    }
  }

  if (!safeCss(css)) {
    return 'External resources and CSS escapes are not supported.';
  }

  return '';
}


