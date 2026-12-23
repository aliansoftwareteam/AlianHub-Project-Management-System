const mongoC = require("../../../utils/mongo-handler/mongoQueries")
const { dbCollections } = require('../../../Config/collections');
const bcrypt = require('bcrypt');
const config = require("../../../Config/config");
const logger = require("../../../Config/loggerConfig");
const serviceCtr = require("../../serviceFunction.js")
const sendMail = require("../../service.js");
const { removeCacheAndCookie } = require("../../../Config/jwt.js");
const { readCookie, clearOptions, httpOnlyCookies } = require("../../../Config/cookies");
const helperCtr = require("../helper.js");
const sesstionCtr = require("../session.js");
const refreshSession = require("../helpers/refreshSession");
const trackerCode = require("../helpers/trackerCode");
const workspaceHint = require("../helpers/workspaceHint");
const mongoose = require("mongoose");
const { removeCache } = require("../../../utils/commonFunctions.js");
const { updateUserFun } = require("../../Users/controller.js");



const { addAndRemoveUserInMongodbNotificationCount, generateTokenV2Fun, sessionRefusalFor, verifyAuth } = require('./authHelpers');
const twoFactorRules = require('../helpers/twoFactorRules');
const { pinSessionTenant } = require('../../../Config/tenant');
const { getRoleType, isPrivileged } = require('../../../Config/permissionGuard');
const { requestAddress } = require('../../../utils/requestAddress');
const { signedInPersonOnly } = require('../helpers/accountSecurity');
exports.manageAttempt = (req, res) => {
    helperCtr.manageResetAttempt(req.ip, req.body, (mRes) => {
        if (!mRes.status) {
            res.status(mRes.statusCode).json({message: mRes.message});
            return;
        }
        res.status(400).json(req.errorMessageObject);
    });
};

/**
 * Check Permission
 * @param {Object} req 
 * @param {Object} res 
 * @returns 
 */

exports.removeUserNotification = async (req,res) => {
    const companyId = pinSessionTenant(req, res);
    if (!companyId) return;
    if (!(req.body && req.body.userId)) {
        res.send({
            status: false,
            statusText: "UserId is required"
        })
        return;
    }

    let type = req.body.type !== undefined && req.body.type ? req.body.type : "Remove" 
    const userId = String(req.body.userId);

    // Joining adds only yourself; taking someone else out follows their removal by an owner or admin.
    if (userId !== String(req.uid || '')) {
        const mayActForOthers = type !== 'Add' && isPrivileged(await getRoleType(companyId, req.uid));
        if (!mayActForOthers) {
            res.status(403).send({ status: false, statusText: 'You can only change your own notification count.' });
            return;
        }
    }

    addAndRemoveUserInMongodbNotificationCount(companyId,userId,type).then((response)=>{
        res.send(response)
    }).catch((error)=>{
        res.send(error);
    })
}

/**
 * Add And Remove User In Mongodb For NotificationCount
 * @param {Array} UserIds - User Ids which is need to update
 * @param {String} CompanyId - Company Id In which Count is need to update
 * @param {Object} Type - Type If it is Add Or Remove
 * @returns {Promise<String>} - Promuise which is return Response from db
 *                           Rejects with an error message if any issues occur during the Process.
 */

/**
 * Issue a real session for `uid`: check the account, create the session row,
 * mint the access token, set the auth cookies, and respond. Password, 2FA,
 * magic-link and setup sign-ins all end here. On failure it sets
 * req.errorMessageObject and calls next() (the route's manageAttempt handler
 * returns the error), before any session row exists.
 */
const finalizeSession = async (req, res, uid, next, onSuccess) => {
    let refusal;
    try {
        refusal = await sessionRefusalFor(uid);
    } catch (error) {
        logger.error(`finalizeSession: ${error.message || error}`);
        refusal = {message: "unauthorize user"};
    }
    if (refusal) {
        req.errorMessageObject = refusal;
        next();
        return;
    }
    const clientIp = requestAddress(req);
    sesstionCtr.insertSessionFun({userId: uid}, req.headers['user-agent'] || "", clientIp, (sData) => {
        if (!(sData && sData.status)) {
            req.errorMessageObject = {message: "unauthorize user"};
            next();
            return;
        }
        generateTokenV2Fun(uid, sData.data.refreshToken, (gData) => {
            if (!(gData && gData.status)) {
                req.errorMessageObject = gData;
                next();
                return;
            }
            const setCookie = {
                maxAge: serviceCtr.convertToSeconds(process.env.JWT_EXP)*1000,
                httpOnly: httpOnlyCookies(),
                secure: config.NODE_ENV === "production",
                sameSite: config.NODE_ENV === "production" ? "Strict" : "Lax",
                domain: process.env.NODE_ENV === "production" ? req.hostname : undefined,
            };
            res.cookie("refreshToken", sData.data.refreshToken, { ...setCookie, maxAge: Number(process.env.SESSIONEXPIREDTIME || 172800)*1000 });
            res.cookie("accessToken", gData.token, { ...setCookie });
            workspaceHint.rememberWorkspace(req, res);
            const payload = {
                uid: uid,
                refreshToken: sData.data.refreshToken,
                accessToken: gData.token
            };
            if (typeof onSuccess === "function") {
                onSuccess(payload);
                return;
            }
            res.status(200).json(payload);
        });
    });
};
exports.finalizeSession = finalizeSession;

exports.loginAuth = (req, res, next) => {
    try {
        verifyAuth(req.body, (lUserRes) => {
            if (lUserRes.status) {
                if (lUserRes.isResetPassword) {
                    res.status(200).json({
                        uid: lUserRes.data._id,
                        isResetPassword: lUserRes.isResetPassword
                    });
                    return;
                }
                // 2FA gate (password login only, Phase 1): if the account has
                // TOTP enabled, do NOT create a session here. Return a short
                // lived tempToken (signed with a separate secret) that the
                // client must exchange at /api/v2/auth/2fa/validate with a TOTP
                // or recovery code. Accounts without 2FA take the path below,
                // unchanged.
                if (lUserRes.data && lUserRes.data.twoFactorEnabled) {
                    const tempToken = twoFactorRules.issueTempToken(lUserRes.data._id);
                    res.status(200).json({
                        status: true,
                        twoFactorRequired: true,
                        tempToken,
                        uid: lUserRes.data._id
                    });
                    return;
                }
                finalizeSession(req, res, lUserRes.data._id, next);
                return;
            }
            req.errorMessageObject = {message: lUserRes.message};
            next();
        });
    } catch (error) {
        req.errorMessageObject = {message: error.message ? error.message : error};
        next();
    }
};

exports.issueTrackerCode = async (req, res) => {
    const refuse = (statusCode, message) => res.status(statusCode).json({ status: false, statusText: message, message });
    try {
        if (!(req.uid && req.sessionId)) return refuse(401, 'Sign in to connect the desktop tracker.');
        const codeChallenge = req.body && req.body.codeChallenge;
        if (codeChallenge && !trackerCode.isCodeChallenge(codeChallenge)) {
            return refuse(400, 'The desktop tracker sent an unusable code challenge.');
        }
        const issued = await trackerCode.issueTrackerCode({ userId: req.uid, sessionId: req.sessionId, codeChallenge });
        if (!issued) return refuse(401, 'Your session is expired');
        return res.status(200).json({ status: true, statusText: 'OK', data: { code: issued.code, expiresAt: issued.expiresAt } });
    } catch (error) {
        logger.error(`issueTrackerCode: ${error.message || error}`);
        return refuse(400, 'Could not create a tracker sign-in code.');
    }
};

exports.loginAuthTracker = async (req, res) => {
    const invalid = () => res.status(400).json({message: 'Invalid or expired tracker sign-in code'});
    try {
        const { code, refreshToken, userId, codeVerifier } = req.body || {};
        // Tracker builds released before one-time codes post the deep-link value as `refreshToken`.
        const redeemed = await trackerCode.redeemTrackerCode(code || refreshToken, codeVerifier || (req.body || {}).code_verifier);
        if (!redeemed.ok) {
            if (redeemed.reason === 'legacy') {
                return res.status(400).json({message: 'This desktop tracker is too old to sign in. Update it and try again.'});
            }
            return invalid();
        }
        const sessionUserId = redeemed.userId;
        if (userId && String(userId) !== sessionUserId) return invalid();

        const refusal = await sessionRefusalFor(sessionUserId).catch((error) => {
            logger.error(`loginAuthTracker: ${error.message || error}`);
            return { message: 'unauthorize user' };
        });
        if (refusal) return invalid();

        const clientIp = requestAddress(req);
        sesstionCtr.insertSessionFun({userId: sessionUserId}, req.headers['user-agent'] || "", clientIp, (sData) => {
            if (!(sData && sData.status)) return invalid();
            generateTokenV2Fun(sessionUserId, sData.data.refreshToken, (gData) => {
                if (!(gData && gData.status)) return invalid();
                res.status(200).json({
                    uid: sessionUserId,
                    refreshToken: sData.data.refreshToken,
                    accessToken: gData.token
                });
            });
        });
    } catch (error) {
        res.status(400).json({message: error.message ? error.message : error});
    }
}

exports.logout = async (req, res) => {
    try {
        if (!(await signedInPersonOnly(req, res))) return;
    } catch (error) {
        logger.error(`logout: ${error.message || error}`);
        res.status(400).json({ message: 'Could not sign out.' });
        return;
    }
    sesstionCtr.removeSession(req, async(data) => {
        if (!data.status) {
            res.status(400).json({
                message: data.message
            });
            return;
        }
        const deleteCookie = { 
            domain: process.env.NODE_ENV === "production" ? req.hostname : undefined,
            expires: new Date(0)
        }
        if (req.uid && mongoose.Types.ObjectId.isValid(String(req.uid))) {
            await mongoC.MongoDbCrudOpration('global', {
                type: dbCollections.USERS,
                data: [
                    { _id: new mongoose.Types.ObjectId(String(req.uid)) },
                    { $set: { isOnline: false, lastActive: new Date() } }
                ]
            }, "updateOne");
            await removeCache(`UserData:${req.uid}`)
            await removeCache('UserAllData:',true)
        }

        res.cookie("accessToken","deleted",{...deleteCookie})
        res.cookie("refreshToken","deleted",{...deleteCookie})
        workspaceHint.forgetWorkspace(req, res);
        
        res.status(200).json({
            status: true,
            message: data
        });
    });
};

exports.testV2 = (req, res) => {
    res.json(req.body);
}

const refuseRefresh = (res, reason) => {
    if (reason === 'userRequired') {
        return res.status(400).json({ status: false, statusText: "The user id is required." });
    }
    if (reason === 'rotated') {
        return res.status(409).json({
            status: false,
            statusText: "This refresh token was just exchanged. Retry with the current one.",
            isRotated: true
        });
    }
    res.clearCookie('accessToken', clearOptions(res.req));
    res.clearCookie('refreshToken', clearOptions(res.req));
    return res.status(400).json({ message: "Your session is expired", isLogout: true });
};

exports.generateTokenV2 = async (req, res) => {
    const refreshToken = req.headers['refresh-token'] || readCookie(req, 'refreshToken') || "";
    if (!refreshToken) {
        res.status(400).json({
            status: false,
            statusText: "Please provide a refresh token."
        });
        return;
    }
    try {
        const resolved = await refreshSession.resolveRefreshSession(refreshToken, req.body && req.body.uid);
        if (!resolved.ok) return refuseRefresh(res, resolved.reason);
        const rotated = await refreshSession.rotateRefreshSession(resolved);
        if (!rotated.ok) return refuseRefresh(res, rotated.reason);

        generateTokenV2Fun(rotated.userId, rotated.refreshToken, async (gData) => {
            if (!(gData && gData.status)) {
                await removeCacheAndCookie("", "", res, rotated.refreshToken);
                res.status(400).json(gData);
                return;
            }
            const setCookie = {
                httpOnly: httpOnlyCookies(),
                secure: config.NODE_ENV === "production",
                sameSite: config.NODE_ENV === "production" ? "Strict" : "Lax",
                domain: process.env.NODE_ENV === "production" ? req.hostname : undefined
            };
            res.cookie("refreshToken", rotated.refreshToken, { ...setCookie, maxAge: Math.max(0, rotated.expiresAt * 1000 - Date.now()) });
            res.cookie("accessToken", gData.token, { ...setCookie, maxAge: serviceCtr.convertToSeconds(process.env.JWT_EXP)*1000 });
            res.json({ ...gData, refreshToken: rotated.refreshToken });
        });
    } catch (error) {
        logger.error(`Generate Jwt Token Error: ${error}`);
        await removeCacheAndCookie("", "", res, refreshToken);
        res.status(400).json({
            status: false,
            isLogout: true,
            message: "Authentication failed!"
        });
    }
};


/**
 * Insert Auth Function
 * @param {Object} reqData 
 * @param {Function} cb 
 */
