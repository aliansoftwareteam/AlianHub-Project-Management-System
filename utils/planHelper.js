const { getCompanyDataFun } = require("../Modules/Company/controller/updateCompany");

exports.getCachedCompanyData = async (companyId) => {
    try {
        const response = await getCompanyDataFun([companyId]);
        if (!response) return { success: false, message: "Company data not found" };
        return { success: true, data: response[0] };
    } catch (error) {
        console.error(`Error fetching company data: ${error}`);
        return { success: false, message: "Error fetching company data" };
    }
};
