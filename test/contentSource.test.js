// Copyright (c) Microsoft Corporation. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/* global suite, setup, teardown, test */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const SimulationServer = require('../src/server/server');
const platformModule = require.resolve('cordova-serve/src/platform');
const originalServePlatform = require(platformModule);

suite('contentSource', function () {
    let projectRoot;
    let server;

    function setContent(src, quote) {
        quote = quote || '"';
        fs.writeFileSync(path.join(projectRoot, 'config.xml'),
            '<widget><content src=' + quote + src + quote + ' /></widget>');
    }

    setup(() => {
        projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cordova-content-'));
        setContent('index.html');
        require.cache[platformModule].exports = function () {
            this.projectRoot = projectRoot;
            this.root = path.join(projectRoot, 'www');
            this.port = 8000;
            return Promise.resolve();
        };
        server = Object.create(SimulationServer.prototype);
        server._simulatorProxy = { config: { simHostOptions: { simHostRoot: projectRoot } } };
        server._config = {};
        server._simSocket = { init: () => {} };
        server._prepareRoutes = () => {};
        server._trackServerConnections = () => {};
    });

    teardown(() => {
        require.cache[platformModule].exports = originalServePlatform;
        fs.rmSync(projectRoot, { recursive: true, force: true });
    });

    test('Defaults to index.html when no content source is specified', async () => {
        fs.writeFileSync(path.join(projectRoot, 'config.xml'), '<widget></widget>');
        const result = await server.start('browser', { dir: projectRoot });
        assert.strictEqual(result.urls.app, 'http://localhost:8000/index.html');
    });

    for (const src of ['index.html', 'home.HTM', 'pages/start-page_2.xhtml', 'main', 'pages/~main', './main']) {
        test('Accepts a relative content path: ' + src, async () => {
            setContent(src);
            const result = await server.start('browser', { dir: projectRoot });
            assert.strictEqual(result.urls.app, 'http://localhost:8000/' + src);
        });
    }

    test('Accepts single-quoted content sources', async () => {
        setContent('index.html', '\'');
        const result = await server.start('browser', { dir: projectRoot });
        assert.strictEqual(result.urls.app, 'http://localhost:8000/index.html');
    });

    const invalidSources = [
        '',
        'https://example.com/index.html',
        '/index.html',
        '../index.html',
        'pages/../../index.html',
        'C:\\index.html',
        'index.html?mode=test',
        'index.html#page',
        'index.html | echo sample > sample.txt',
        'index.html&sample.html',
        'index.html;sample.html',
        'index%20page.html',
        'index page.html',
        'index.html\nsample',
        'index.html\n',
        'index.html\r',
        'index.html\t',
        'index$(sample).html',
        'index`sample`.html',
        'index!sample.html',
        'index^sample.html'
    ];
    for (const src of invalidSources) {
        test('Rejects an invalid content source: ' + JSON.stringify(src), async () => {
            setContent(src);
            await assert.rejects(server.start('browser', { dir: projectRoot }),
                /Content src must be a relative path/);
        });
    }

    test('Rejects unsupported characters even when the file exists', async () => {
        const filename = 'index&other.html';
        fs.mkdirSync(path.join(projectRoot, 'www'));
        fs.writeFileSync(path.join(projectRoot, 'www', filename), '<html></html>');
        setContent(filename);
        await assert.rejects(server.start('browser', { dir: projectRoot }),
            /Content src must be a relative path/);
    });
});
