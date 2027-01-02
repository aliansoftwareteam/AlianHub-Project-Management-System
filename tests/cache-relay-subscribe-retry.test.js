const mockClients = [];
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));
jest.mock('../Config/cache/redisDriver', () => ({ active: () => true, baseName: () => 'test' }));
jest.mock('../Config/cache/connection', () => ({
    safeMessage: (error) => error.message,
    openClient: (url, name) => {
        const { EventEmitter } = require('events');
        const client = Object.assign(new EventEmitter(), {
            name, status: 'ready', subscribe: jest.fn(async () => 1), disconnect: jest.fn(), connect: async () => { client.emit('ready'); },
        });
        if (name === 'relay-subscriber') client.subscribe.mockRejectedValueOnce(new Error('Command timed out'));
        mockClients.push(client);
        return client;
    },
}));

const relay = require('../Config/cache/relay');

const subscriber = () => mockClients.find((client) => client.name === 'relay-subscriber');

beforeEach(async () => {
    jest.useFakeTimers();
    mockClients.length = 0;
    await relay.connect('redis://test');
});

afterEach(() => {
    relay.disconnect();
    jest.useRealTimers();
});

it('subscribes again when the first try times out on a connection that stays up', async () => {
    expect(subscriber().subscribe).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(2000);
    expect(subscriber().subscribe).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(10000);
    expect(subscriber().subscribe).toHaveBeenCalledTimes(2);
});

it('does not try again once the relay is stopped', async () => {
    relay.disconnect();
    await jest.advanceTimersByTimeAsync(10000);
    expect(subscriber().subscribe).toHaveBeenCalledTimes(1);
});
