import { codedError } from './shared';

export const DIALECTS = [
    { id: 'sql', labelKey: 'DevTools.sql_standard' },
    { id: 'postgresql', label: 'PostgreSQL' },
    { id: 'mysql', label: 'MySQL' },
    { id: 'mariadb', label: 'MariaDB' },
    { id: 'sqlite', label: 'SQLite' },
    { id: 'tsql', label: 'SQL Server' },
    { id: 'plsql', label: 'Oracle PL/SQL' },
    { id: 'bigquery', label: 'BigQuery' },
    { id: 'snowflake', label: 'Snowflake' },
];
export const MAX_SQL = 500000;

export async function formatSql(text, { language = 'sql', keywordCase = 'upper', tabWidth = 2 } = {}) {
    const source = String(text || '');
    if (!source.trim()) throw codedError('empty_input');
    if (source.length > MAX_SQL) throw codedError('too_long', { max: MAX_SQL });
    const { format } = await import('sql-formatter');
    try {
        return format(source, { language, keywordCase, tabWidth: Number(tabWidth) || 2 });
    } catch (error) {
        throw codedError('sql_invalid', { reason: error.message }, error.message);
    }
}
