import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import './tutor-answer.css';

const remarkPlugins = [remarkMath, remarkGfm];
const rehypePlugins = [displayMath, [rehypeKatex, { trust: false, maxExpand: 200, maxSize: 16 }]];

// Some generated replies put both display delimiters on the same Markdown line.
function displayMath() {
  return (tree, file) => {
    const source = String(file.value);
    function visit(node) {
      const classes = node.properties?.className;
      const offset = node.position?.start.offset;
      if (classes?.includes('math-inline') && offset != null && source.startsWith('$$', offset)) {
        node.properties.className = ['language-math', 'math-display'];
      }
      node.children?.forEach(visit);
    }
    visit(tree);
  };
}

const components = {
  h1: 'h3',
  h2: 'h3',
  table: ({ children }) => <div className="tutor-table" tabIndex={0}><table>{children}</table></div>,
};

export default function TutorAnswer({ content }) {
  return (
    <div className="tutor-answer">
      <Markdown
        skipHtml
        disallowedElements={['img', 'a', 'input']}
        unwrapDisallowed
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={components}
      >
        {content}
      </Markdown>
    </div>
  );
}
