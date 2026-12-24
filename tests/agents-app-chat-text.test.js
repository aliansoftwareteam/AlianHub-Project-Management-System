const ChatText = require('../agents-app/renderer/chatText');
const { createDocument } = require('./support/agentsRenderer');

/* The replies Maya gave Harmit on 23 December, word for word. */
const HARMIT_REPLIES = {
    hi: "Hi! I'm Maya, and I lead the website team with Ravi, Lina, Arjun and Sara. What would you like us to work on? Point me to a task, project or list in AlianHub, or tell me what you need, and I'll split the work across the team.",
    introduce: "Hi, I'm Maya, the AlianHub agent for this website team. I lead a small team of helpers: Ravi, Lina, Arjun and Sara.\n\n**What I can do for you in AlianHub:**\n- Read tasks, docs, comments, goals and project numbers, then summarise or explain them\n- Create tasks and subtasks, add comments and links, tag tasks and link related tasks\n- Move tasks to In progress or In review (a person has to close them)\n- Log time, start and stop timers, and check your timesheet\n- Look at workload, time logged, estimates against actual time, and velocity for your projects\n- Work with the files in this team's folder on your computer\n\n**How I work:**\n- I only act for you, and I can only see and change what you're allowed to.\n- I read things before I change them, and I tell you what changed afterwards. You can undo my changes in AlianHub, and some of them wait for your approval first.\n- For bigger jobs I split the work among my helpers, with no more than three working at once.\n- I can't delete tasks or projects, remove people, or change permissions or billing. You'd do those in AlianHub yourself.\n\nTell me what you need, like \"summarise this sprint\", \"make tasks for the new landing page\" or \"log 2 hours on the header redesign\", and I'll get started.",
    teamCan: "The team is me (Maya) and four helpers: Ravi, Lina, Arjun and Sara. I asked each helper what they can do. All four said they have the same tools and rights in AlianHub, and those are the same as mine. Up to three helpers can work at once, so a bigger job can be split up and done side by side.\n\n**What we can look at (this changes nothing):**\n- **Projects:** projects, their lists and folders, statuses, tags, saved views and working days.\n- **Tasks:** searching tasks, reading one in full (its fields, linked tasks, comments), and seeing your next task.\n- **Docs:** reading docs, their earlier versions and their comments.\n- **Time and progress:** timesheets and where your week stands, plus project numbers: time logged, estimated against actual time, velocity and how tasks moved between statuses.\n- **Goals:** goals and their targets.\n- **Other:** web links to any screen, and the queue of work waiting for an agent.\n\n**What we can change right away (you can undo it in AlianHub):**\n- **Tasks:**\n  - Create tasks and subtasks, and comment or reply on tasks.\n  - Move a task to In progress or In review.\n  - Attach links such as pull requests or docs, add or remove tags, link tasks to each other (blocks, duplicates, relates to), and add a task to another list.\n- **Time:** start and stop timers, or log time you already spent.\n- **Docs:** comment on docs, reply to doc comments, and assign a doc comment to someone.\n\n**What needs your approval in AlianHub first:**\n- Adding a card to a dashboard.\n- Sending your timesheet week for approval.\n\n**Files and PDFs:**\n- We can read, create and edit files in this team's folder on your computer. The folder is empty at the moment.\n- We can merge, split and rotate PDFs, and add a watermark or page numbers.\n\n**What we cannot do:**\n- Close a task. A person has to do that.\n- Delete tasks or projects, remove people, or change permissions or billing.\n- Work when nobody has started a job. We only work while one is running.",
};

const doc = () => createDocument('');

const show = (text, options = {}) => ChatText.render(doc(), text, { picture: (alt) => `Picture: ${alt}`, ...options });

const all = (node) => [node, ...node.descendants()];
const tags = (node, tag) => all(node).filter((n) => n.tagName === tag.toUpperCase());
const tagNames = (node) => new Set(all(node).map((n) => n.tagName));

describe('the chat helper: formatting', () => {
    it('shows bold, italics, struck words and code as formatting, not as marks', () => {
        const box = show('Hello **bold** and *slanted* and _also_ and ~~gone~~ and `npm test`.');
        expect(tags(box, 'strong').map((n) => n.textContent)).toEqual(['bold']);
        expect(tags(box, 'em').map((n) => n.textContent)).toEqual(['slanted', 'also']);
        expect(tags(box, 'del').map((n) => n.textContent)).toEqual(['gone']);
        expect(tags(box, 'code').map((n) => n.textContent)).toEqual(['npm test']);
        expect(box.textContent).toBe('Hello bold and slanted and also and gone and npm test.');
    });

    it('nests bold and italics the way Claude writes them', () => {
        const box = show('***both*** and **a *b* c** and *a **b** c*');
        expect(tags(box, 'strong').map((n) => n.textContent)).toEqual(['both', 'a b c', 'b']);
        expect(tags(box, 'em').map((n) => n.textContent)).toEqual(['both', 'b', 'a b c']);
        expect(box.textContent).toBe('both and a b c and a b c');
    });

    it('shows headings, rules and quotes', () => {
        const box = show('# Plan\n## Week one\n### Monday\n---\n> Keep it **short**.');
        const headings = all(box).filter((n) => n.className.startsWith('md__h '));
        expect(headings.map((n) => [n.className, n.textContent])).toEqual([['md__h md__h--1', 'Plan'], ['md__h md__h--2', 'Week one'], ['md__h md__h--3', 'Monday']]);
        expect(tags(box, 'hr')).toHaveLength(1);
        const quote = tags(box, 'blockquote')[0];
        expect(quote.textContent).toBe('Keep it short.');
        expect(tags(quote, 'strong')[0].textContent).toBe('short');
    });

    it('shows bullet and numbered lists, one level deep, with a numbered list keeping its first number', () => {
        const box = show('- one\n- two\n  - under two\n* three\n\n3. third\n4) fourth');
        const [bullets, numbers] = [tags(box, 'ul')[0], tags(box, 'ol')[0]];
        expect(bullets.children.map((li) => [li.className, li.textContent])).toEqual([
            ['md__item', 'one'], ['md__item', 'two'], ['md__item md__item--sub', 'under two'], ['md__item', 'three'],
        ]);
        expect(numbers.getAttribute('start')).toBe('3');
        expect(numbers.children.map((li) => li.textContent)).toEqual(['third', 'fourth']);
        expect(tags(box, 'ul')).toHaveLength(1);
    });

    it('keeps a line that only looks like a mark as words', () => {
        const box = show('2 * 3 = 6\n#hashtag and snake_case_name and file_name.md');
        expect(tagNames(box).has('EM')).toBe(false);
        expect(tags(box, 'p')).toHaveLength(1);
        expect(box.textContent).toBe('2 * 3 = 6#hashtag and snake_case_name and file_name.md');
        expect(tags(box, 'br')).toHaveLength(1);
    });

    it('shows a code block as it is, marks and all', () => {
        const box = show('Run this:\n```bash\nnpm test -- **all**\n<b>not bold</b>\n```\nDone.');
        const pre = tags(box, 'pre')[0];
        expect(pre.textContent).toBe('npm test -- **all**\n<b>not bold</b>');
        expect(tagNames(pre).has('STRONG')).toBe(false);
        expect(tagNames(pre).has('B')).toBe(false);
        expect(tags(box, 'p').map((p) => p.textContent)).toEqual(['Run this:', 'Done.']);
    });

    it('shows a table with its header and alignment', () => {
        const box = show('| Agent | Skills | Jobs |\n|:--|:-:|--:|\n| **Maya** | 3 | 12 |\n| Ravi | 2 |');
        expect(tags(box, 'th').map((c) => [c.textContent, c.className])).toEqual([
            ['Agent', 'md__cell'], ['Skills', 'md__cell md__cell--center'], ['Jobs', 'md__cell md__cell--right'],
        ]);
        expect(tags(box, 'tr').slice(1).map((row) => row.children.map((c) => c.textContent))).toEqual([['Maya', '3', '12'], ['Ravi', '2', '']]);
        expect(tags(box, 'strong')[0].textContent).toBe('Maya');
        expect(box.firstChild.className).toBe('md__table-wrap');
    });

    it('opens a web link in the browser, never in the window', () => {
        const opened = [];
        const box = show('See [the guide](https://docs.alianhub.com/agents) or https://alianhub.com/pricing.', { onLink: (href) => opened.push(href) });
        const links = tags(box, 'a');
        expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('title')])).toEqual([
            ['the guide', 'https://docs.alianhub.com/agents', 'https://docs.alianhub.com/agents'],
            ['https://alianhub.com/pricing', 'https://alianhub.com/pricing', 'https://alianhub.com/pricing'],
        ]);
        let prevented = false;
        links[0].dispatchEvent({ type: 'click', preventDefault() { prevented = true; } });
        links[1].click();
        expect(prevented).toBe(true);
        expect(opened).toEqual(['https://docs.alianhub.com/agents', 'https://alianhub.com/pricing']);
        expect(box.textContent).toBe('See the guide or https://alianhub.com/pricing.');
    });

    it('shows links as plain words where nothing can open them', () => {
        const box = show('See [the guide](https://docs.alianhub.com/agents).');
        expect(tags(box, 'a')).toHaveLength(0);
        expect(box.textContent).toBe('See the guide.');
    });

    it('gives the short line under a face the words alone, on one line', () => {
        expect(ChatText.plain('**Hi!** I am *Maya*.\n\n- one\n- `two`\n\n[Docs](https://x.y) ![logo](https://x.y/l.png)')).toBe('Hi! I am Maya. one two Docs logo');
        expect(ChatText.plain(HARMIT_REPLIES.introduce)).not.toMatch(/\*\*|^- /m);
    });
});

describe('the chat helper: what it never does', () => {
    it('shows broken and mixed marks as text', () => {
        expect(show('**bold with no end').textContent).toBe('**bold with no end');
        expect(show('*mixed** marks').textContent).toBe('*mixed** marks');
        expect(show('a `code span with no end').textContent).toBe('a `code span with no end');
        expect(show('[a link](with no end').textContent).toBe('[a link](with no end');
        const crossed = show('**bold *and** italic*');
        expect(crossed.textContent).toBe('bold *and italic*');
        expect(tags(crossed, 'strong').map((n) => n.textContent)).toEqual(['bold *and']);
        expect(tags(crossed, 'em')).toHaveLength(0);
    });

    it('shows HTML and script as words, building no element from them', () => {
        const hostile = '<script>alert(1)</script><img src=x onerror="alert(2)"><a href="javascript:alert(3)">click</a><iframe src="evil.html"></iframe>';
        const box = show(hostile, { onLink: () => {} });
        expect(box.textContent).toBe(hostile);
        ['SCRIPT', 'IMG', 'IFRAME', 'A'].forEach((tag) => expect(tagNames(box).has(tag)).toBe(false));
        expect(all(box).every((n) => [...n.attrs.keys()].every((name) => ['class', 'href', 'title', 'start'].includes(name)))).toBe(true);
    });

    it('never makes a link of javascript:, data: or any other kind than the web', () => {
        const opened = [];
        const box = show('[one](javascript:alert(1)) [two](JAVASCRIPT:alert(1)) [three](  javascript:alert(1)) [four](data:text/html;base64,PHNjcmlwdD4=) [five](vbscript:x) [six](file:///C:/Windows) [seven](report.md) [eight](https://ok.example)', { onLink: (href) => opened.push(href) });
        const links = tags(box, 'a');
        expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://ok.example']);
        expect(box.textContent).toBe('one two three four five six seven eight');
        expect(ChatText.isWebLink('javascript:alert(1)')).toBe(false);
        expect(ChatText.isWebLink('https://ok.example/a b')).toBe(false);
        expect(ChatText.isWebLink('https://ok.example/a?b=c')).toBe(true);
    });

    it('never fetches a picture: it shows as a link, or as words', () => {
        const opened = [];
        const withLinks = show('Here: ![the new logo](https://cdn.example.com/logo.png) and ![tracker](data:image/png;base64,AAAA)', { onLink: (href) => opened.push(href) });
        expect(tagNames(withLinks).has('IMG')).toBe(false);
        const pic = tags(withLinks, 'a')[0];
        expect([pic.className, pic.textContent, pic.getAttribute('href')]).toEqual(['md__link md__pic', 'Picture: the new logo', 'https://cdn.example.com/logo.png']);
        expect(withLinks.textContent).toBe('Here: Picture: the new logo and tracker');
        pic.click();
        expect(opened).toEqual(['https://cdn.example.com/logo.png']);
        const words = show('![the new logo](https://cdn.example.com/logo.png)');
        expect(tagNames(words).has('IMG')).toBe(false);
        expect(tagNames(words).has('A')).toBe(false);
        expect(words.textContent).toBe('Picture: the new logo');
    });

    it('shows a 10,000-character reply whole, and fast', () => {
        const plainLong = `${'All of this stays. '.repeat(527)}End.`;
        expect(plainLong.length).toBeGreaterThanOrEqual(10000);
        expect(show(plainLong).textContent).toBe(plainLong);
        const listLong = Array.from({ length: 250 }, (_, n) => `- **Step ${n + 1}:** read the brief, then write the part about item ${n + 1}.`).join('\n');
        expect(listLong.length).toBeGreaterThan(10000);
        const started = Date.now();
        const box = show(listLong);
        expect(tags(box, 'li')).toHaveLength(250);
        expect(tags(box, 'li')[249].textContent).toBe('Step 250: read the brief, then write the part about item 250.');
        expect(Date.now() - started).toBeLessThan(1000);
    });

    it('stays quick on text written to slow it down', () => {
        const started = Date.now();
        ['*a '.repeat(4000), '['.repeat(5000), '`` ` '.repeat(2500), `# ${' #'.repeat(5000)}x`, `${'_'.repeat(3000)}x${'*'.repeat(3000)}`].forEach((text) => show(text));
        expect(Date.now() - started).toBeLessThan(2000);
    });
});

describe('the chat helper: Harmit\'s replies of 23 December', () => {
    it('shows "Hi" as one plain paragraph', () => {
        const box = show(HARMIT_REPLIES.hi);
        expect(tags(box, 'p')).toHaveLength(1);
        expect(box.textContent).toBe(HARMIT_REPLIES.hi);
    });

    it('shows "introduce your self" with bold headings and real lists, nothing cut', () => {
        const box = show(HARMIT_REPLIES.introduce);
        expect(tags(box, 'strong').map((n) => n.textContent)).toEqual(['What I can do for you in AlianHub:', 'How I work:']);
        expect(tags(box, 'ul').map((ul) => ul.children.length)).toEqual([6, 4]);
        expect(box.textContent).not.toMatch(/\*\*|…/);
        expect(box.textContent).toContain('and I\'ll get started.');
    });

    it('shows "what team can do" with every section, the sub-list under Tasks and the last line', () => {
        const box = show(HARMIT_REPLIES.teamCan);
        expect(tags(box, 'ul')).toHaveLength(5);
        expect(all(box).filter((n) => n.className === 'md__item md__item--sub').map((n) => n.textContent.slice(0, 24))).toEqual([
            'Create tasks and subtask', 'Move a task to In progre', 'Attach links such as pul',
        ]);
        expect(tags(box, 'strong').map((n) => n.textContent)).toContain('What we cannot do:');
        expect(box.textContent).toContain('We only work while one is running.');
        expect(box.textContent).not.toMatch(/\*\*|…/);
    });
});
