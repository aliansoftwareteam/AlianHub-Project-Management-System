const { databaseUrl } = require('../utils/mongo-handler/databaseUrl');

describe('databaseUrl', () => {
    it('adds the database and the admin auth source to a plain address', () => {
        expect(databaseUrl('mongodb://localhost:27017', 'global')).toBe('mongodb://localhost:27017/global?authSource=admin');
        expect(databaseUrl('mongodb://localhost:27017//', 'global')).toBe('mongodb://localhost:27017/global?authSource=admin');
    });

    it('puts the database before the options an address already carries', () => {
        const url = 'mongodb://u:p@a.net:27017,b.net:27017/?authSource=admin&replicaSet=rs0&tls=true';
        expect(databaseUrl(url, 'global')).toBe('mongodb://u:p@a.net:27017,b.net:27017/global?authSource=admin&replicaSet=rs0&tls=true');
    });

    it('keeps an auth source the address names', () => {
        expect(databaseUrl('mongodb://h:1/?authSource=users', 'c1')).toBe('mongodb://h:1/c1?authSource=users');
    });

    it('leaves the auth source of an SRV address to its DNS records', () => {
        expect(databaseUrl('mongodb+srv://u:p@cluster.example.net/', 'global')).toBe('mongodb+srv://u:p@cluster.example.net/global');
        expect(databaseUrl('mongodb+srv://u:p@cluster.example.net/?retryWrites=true', 'c1')).toBe('mongodb+srv://u:p@cluster.example.net/c1?retryWrites=true');
    });

    it('names no database when given none', () => {
        expect(databaseUrl('mongodb://h:1/?tls=true')).toBe('mongodb://h:1/?tls=true&authSource=admin');
    });
});
