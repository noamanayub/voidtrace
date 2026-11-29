// Instruction files are bundled as raw strings (webpack asset/source).
declare module '*.md' { const text: string; export default text }
declare module '*.txt' { const text: string; export default text }
