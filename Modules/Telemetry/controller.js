const { getInstanceId } = require('../../Config/instanceId');
const { isEnabled } = require('./ping');

exports.status = (req, res) => {
    res.json({
        status: true,
        statusText: 'Telemetry status.',
        data: {
            enabled: isEnabled(),
            instanceId: getInstanceId() || null,
            registryUrl: (process.env.REGISTRY_URL || '').trim() || null,
        },
    });
};
