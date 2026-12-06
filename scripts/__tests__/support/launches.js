// Finds, in the source of a test, a shell started outside runSandboxed (LUMN-154).
//
// docs/rules/tests.md asks that every shell script under test be started through runSandboxed: a
// socket on stdin makes bash load the developer's ~/.bashrc, and a hang must fail its test, not the
// suite. Each call site was moved by hand, and moving one back to spawnSync broke no test: the rule
// held only as long as nobody forgot it. This detection is applied to every file of
// scripts/__tests__ by launches-support.test.js.
//
// What counts as starting a shell: a synchronous launch (spawnSync, execFileSync, execFile) whose
// command is bash, sh or a .sh script; exec and execSync, which always go through a shell; and a
// background spawn of a shell whose stdin is not 'ignore'. An exception is announced on the line
// just above the call, by a comment that starts with `unsandboxed:` and gives its reason.

// Not a method: `pattern.exec(text)` starts nothing.
const LAUNCH = /(?<![\w$.])(spawnSync|execFileSync|execFile|execSync|exec|spawn)\(/g;
const SHELL = /\bBASH\b|['"`](?:[^'"`]*\/)?(?:ba)?sh['"`]|\.sh['"`]/;
const STDIN_IGNORED = /\bstdio:\s*(?:'ignore'|\[\s*'ignore')/;
const EXCEPTION = /^\s*\/\/\s*unsandboxed:\s*\S/;

/**
 * The index where a stretch of code ends: the first character, from `start` on and outside any
 * string, for which `ends(character, depth)` holds, the depth counting parentheses.
 *
 * @param {string} text
 * @param {number} start
 * @param {(character: string, depth: number) => boolean} ends
 * @returns {number}  the length of the text when nothing ends it
 */
function endOf(text, start, ends) {
    let depth = 0;
    let quote = null;
    for (let index = start; index < text.length; index++) {
        const character = text[index];
        if (quote) {
            if (character === '\\') {
                index++;
            } else if (character === quote) {
                quote = null;
            }
            continue;
        }
        if (`'"\``.includes(character)) {
            quote = character;
        } else if (character === '(') {
            depth++;
        } else if (character === ')') {
            depth--;
        }
        if (ends(character, depth)) {
            return index;
        }
    }
    return text.length;
}

/**
 * Every shell the source starts outside runSandboxed, with the line its call starts on.
 *
 * @param {string} source
 * @returns {{line: number, call: string}[]}
 */
export function unsandboxedShells(source) {
    const lines = source.split('\n');
    return [...source.matchAll(LAUNCH)]
        .map((match) => {
            const name = match[1];
            const open = match.index + match[0].length - 1;
            const args = source.slice(
                open + 1,
                endOf(source, open, (character, depth) => depth === 0),
            );
            const command = args.slice(
                0,
                endOf(args, 0, (character, depth) => character === ',' && depth === 0),
            );
            const line = source.slice(0, match.index).split('\n').length;
            return { name, args, command, line };
        })
        .filter(({ name, args, command }) => {
            if (name === 'exec' || name === 'execSync') {
                return true;
            }
            if (!SHELL.test(command)) {
                return false;
            }
            return name !== 'spawn' || !STDIN_IGNORED.test(args);
        })
        .filter(({ line }) => !EXCEPTION.test(lines[line - 2] ?? ''))
        .map(({ line }) => ({ line, call: lines[line - 1].trim() }));
}
