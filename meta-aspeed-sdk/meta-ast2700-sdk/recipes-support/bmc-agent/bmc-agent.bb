SUMMARY = "BMC LLM agent service (pi-agent-core + pi-ai, Node.js)"
DESCRIPTION = "systemd unit + on-device LLM agent bundle, built in-tree from the open-source bmc-llm-agent-oss repository (git fetch + npm build). agent.mjs lands in ${datadir}/bmc-agent (rofs); /var/lib/bmc-agent/ stays as the rwfs hot-deploy override path."
LICENSE = "Apache-2.0"
LIC_FILES_CHKSUM = "file://LICENSE;md5=3f82197b66b2ca0805339e292b54a872"

SRC_URI = "git://github.com/iasiv5/bmc-llm-agent-oss.git;protocol=https;branch=main;destsuffix=bmc-llm-agent \
           file://bmc-agent.service"
SRCREV = "ae23a90391e76734fd4c96791c8f63e573e73427"

S = "${WORKDIR}/bmc-llm-agent"

DEPENDS = "nodejs-native"

inherit systemd

SYSTEMD_PACKAGES = "${PN}"
SYSTEMD_SERVICE:${PN} = "bmc-agent.service"
SYSTEMD_AUTO_ENABLE:${PN} = "enable"

RDEPENDS:${PN} = "nodejs-bin"

do_compile() {
    npm install --no-audit --no-fund
    npm run build
}

do_install() {
    install -d ${D}${systemd_system_unitdir}
    install -m 0644 ${WORKDIR}/bmc-agent.service ${D}${systemd_system_unitdir}/bmc-agent.service
    install -d ${D}${datadir}/bmc-agent
    install -m 0755 ${S}/dist/agent.mjs ${D}${datadir}/bmc-agent/agent.mjs
}

FILES:${PN} = "${systemd_system_unitdir}/bmc-agent.service ${datadir}/bmc-agent/agent.mjs"
