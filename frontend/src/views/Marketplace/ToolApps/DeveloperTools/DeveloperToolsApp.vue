<template>
    <ToolAppShell title-key="DevTools.title" subtitle-key="DevTools.subtitle" :tools="TOOLS" :categories="categories" />
</template>

<script setup>
import { ToolAppShell } from '../shared';

const TOOLS = [
    { id: 'json-format', name: 'DevTools.json_format', desc: 'DevTools.json_format_desc', icon: '{ }', category: 'format', keywords: ['json', 'pretty', 'minify', 'validate', 'lint'], component: () => import('./tools/JsonFormatterTool.vue') },
    { id: 'json-diff', name: 'DevTools.json_diff', desc: 'DevTools.json_diff_desc', icon: '⇄', category: 'format', keywords: ['json', 'compare', 'difference'], component: () => import('./tools/JsonDiffTool.vue') },
    { id: 'yaml-json', name: 'DevTools.yaml_json', desc: 'DevTools.yaml_json_desc', icon: '🔁', category: 'format', keywords: ['yaml', 'yml', 'json', 'convert'], component: () => import('./tools/YamlJsonTool.vue') },
    { id: 'xml-format', name: 'DevTools.xml_format', desc: 'DevTools.xml_format_desc', icon: '</>', category: 'format', keywords: ['xml', 'pretty', 'validate'], component: () => import('./tools/XmlFormatterTool.vue') },
    { id: 'sql-format', name: 'DevTools.sql_format', desc: 'DevTools.sql_format_desc', icon: '🗄️', category: 'format', keywords: ['sql', 'query', 'pretty', 'postgres', 'mysql'], component: () => import('./tools/SqlFormatterTool.vue') },
    { id: 'base64', name: 'DevTools.base64', desc: 'DevTools.base64_desc', icon: '🔤', category: 'encode', keywords: ['base64', 'encode', 'decode', 'data url'], component: () => import('./tools/Base64Tool.vue') },
    { id: 'url', name: 'DevTools.url', desc: 'DevTools.url_desc', icon: '🔗', category: 'encode', keywords: ['url', 'uri', 'percent', 'query', 'encode', 'decode'], component: () => import('./tools/UrlTool.vue') },
    { id: 'html-entities', name: 'DevTools.entities', desc: 'DevTools.entities_desc', icon: '&;', category: 'encode', keywords: ['html', 'entity', 'escape', 'unescape'], component: () => import('./tools/HtmlEntitiesTool.vue') },
    { id: 'hash', name: 'DevTools.hash', desc: 'DevTools.hash_desc', icon: '#', category: 'encode', keywords: ['sha', 'sha256', 'sha1', 'sha512', 'hmac', 'checksum', 'digest'], component: () => import('./tools/HashTool.vue') },
    { id: 'number-base', name: 'DevTools.number_base', desc: 'DevTools.number_base_desc', icon: '🔢', category: 'encode', keywords: ['binary', 'hex', 'octal', 'decimal', 'radix'], component: () => import('./tools/NumberBaseTool.vue') },
    { id: 'uuid', name: 'DevTools.uuid', desc: 'DevTools.uuid_desc', icon: '🆔', category: 'generate', keywords: ['uuid', 'guid', 'v4', 'v7', 'nanoid', 'id'], component: () => import('./tools/UuidTool.vue') },
    { id: 'random-string', name: 'DevTools.random_string', desc: 'DevTools.random_string_desc', icon: '🎲', category: 'generate', keywords: ['password', 'secret', 'token', 'random', 'key'], component: () => import('./tools/RandomStringTool.vue') },
    { id: 'jwt', name: 'DevTools.jwt', desc: 'DevTools.jwt_desc', icon: '🎫', category: 'test', keywords: ['jwt', 'token', 'bearer', 'claims', 'decode'], component: () => import('./tools/JwtDecoderTool.vue') },
    { id: 'regex', name: 'DevTools.regex', desc: 'DevTools.regex_desc', icon: '.*', category: 'test', keywords: ['regex', 'regexp', 'pattern', 'match', 'replace'], component: () => import('./tools/RegexTesterTool.vue') },
    { id: 'cron', name: 'DevTools.cron', desc: 'DevTools.cron_desc', icon: '⏰', category: 'test', keywords: ['cron', 'crontab', 'schedule'], component: () => import('./tools/CronTool.vue') },
    { id: 'timestamp', name: 'DevTools.timestamp', desc: 'DevTools.timestamp_desc', icon: '🕒', category: 'test', keywords: ['unix', 'epoch', 'time', 'date', 'timezone', 'iso'], component: () => import('./tools/TimestampTool.vue') },
    { id: 'subnet', name: 'DevTools.subnet', desc: 'DevTools.subnet_desc', icon: '🌐', category: 'test', keywords: ['cidr', 'ip', 'ipv4', 'netmask', 'network'], component: () => import('./tools/SubnetTool.vue') },
    { id: 'chmod', name: 'DevTools.chmod', desc: 'DevTools.chmod_desc', icon: '🔐', category: 'test', keywords: ['chmod', 'permissions', 'unix', 'octal'], component: () => import('./tools/ChmodTool.vue') },
    { id: 'http-status', name: 'DevTools.http_status', desc: 'DevTools.http_status_desc', icon: '📡', category: 'reference', keywords: ['http', 'status', 'code', '404', '500'], component: () => import('./tools/HttpStatusTool.vue') },
];

const categories = [
    { key: 'format', label: 'DevTools.cat_format' },
    { key: 'encode', label: 'DevTools.cat_encode' },
    { key: 'generate', label: 'DevTools.cat_generate' },
    { key: 'test', label: 'DevTools.cat_test' },
    { key: 'reference', label: 'DevTools.cat_reference' },
];
</script>
