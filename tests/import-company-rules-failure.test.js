const mockCrud = jest.fn();
jest.mock('../utils/mongo-handler/mongoQueries', () => ({ MongoDbCrudOpration: (...args) => mockCrud(...args) }));
jest.mock('../Config/loggerConfig', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }));
jest.mock('../utils/commonFunctions', () => ({ removeCache: jest.fn() }));
jest.mock('../Modules/Sprints/controller', () => ({ addSprintFun: jest.fn() }));
jest.mock('../Modules/MainChats/controller', () => ({ updateMainChat: jest.fn() }));
jest.mock('../Modules/Company/controller/updateCompany', () => ({}));

const { importCompanyRules } = require('../utils/data');

it('answers with the failure when the first rules cannot be written, instead of never answering', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockCrud.mockImplementation(async (companyId, query, method) => {
        if (method === 'insertMany') throw new Error('Timed out while checking out a connection from connection pool');
        return [];
    });
    await expect(importCompanyRules('6f0000000000000000000c01')).rejects.toThrow('Timed out');
});
