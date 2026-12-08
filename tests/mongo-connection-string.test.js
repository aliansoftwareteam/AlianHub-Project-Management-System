const { withDatabase } = require('../utils/mongo-handler/connectionString');

const admin = { adminAuth: true };

describe('withDatabase', () => {
    it('adds the database and admin auth to a bare address', () => {
        expect(withDatabase('mongodb://localhost:27017/', 'global', admin)).toBe('mongodb://localhost:27017/global?authSource=admin');
    });

    it('puts the database before an existing query string', () => {
        const url = 'mongodb://u:p@a:27017,b:27017/?authSource=admin&replicaSet=rs0&tls=true';
        expect(withDatabase(url, 'global', admin)).toBe('mongodb://u:p@a:27017,b:27017/global?authSource=admin&replicaSet=rs0&tls=true');
    });

    it('adds admin auth to a query that has none', () => {
        expect(withDatabase('mongodb://a:27017/?tls=true', 'global', admin)).toBe('mongodb://a:27017/global?authSource=admin&tls=true');
    });

    it('leaves authSource to the SRV record', () => {
        expect(withDatabase('mongodb+srv://c.example.net/?retryWrites=true', 'global', admin)).toBe('mongodb+srv://c.example.net/global?retryWrites=true');
    });

    it('works without a database name', () => {
        expect(withDatabase('mongodb://a:27017', '', admin)).toBe('mongodb://a:27017/?authSource=admin');
    });
});
