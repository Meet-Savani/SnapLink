import express from 'express';
import mongoose, { Schema, model } from 'mongoose';
import cors from 'cors';
import { nanoid } from 'nanoid';
import isURL from 'validator/lib/isURL.js';
import dotenv from 'dotenv';
import QRCode from 'qrcode';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

dotenv.config();

const app = express();
const execPromise = promisify(exec);
const PORT = process.env.PORT || 3000;

// CORS configuration supporting cross-origin requests
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization', 'x-user-id', 'X-User-Id'],
}));

// Global middleware for preflight and standard CORS headers
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-user-id, X-User-Id, *');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

app.use(express.json());

// Helper function to resolve mongodb+srv:// using system DNS if Node c-ares fails on Windows
const resolveSrvFallback = async (srvUri) => {
    try {
        const match = srvUri.match(/mongodb\+srv:\/\/([^:]+):([^@]+)@([^\/\?]+)(.*)/);
        if (!match) return null;
        const [, user, pass, host, rest] = match;

        console.log(`Resolving Atlas nodes for ${host} using system DNS...`);
        const { stdout } = await execPromise(`powershell.exe -NoProfile -Command "Resolve-DnsName -Name _mongodb._tcp.${host} -Type SRV | Select-Object -ExpandProperty NameTarget"`);
        const nodes = stdout.trim().split(/\r?\n/).map(n => `${n.trim()}:27017`).filter(Boolean).join(',');
        if (!nodes) return null;

        let options = 'ssl=true&authSource=admin&retryWrites=true&w=majority';
        try {
            const { stdout: txtOut } = await execPromise(`powershell.exe -NoProfile -Command "Resolve-DnsName -Name ${host} -Type TXT | Select-Object -ExpandProperty Strings"`);
            const txt = txtOut.trim();
            if (txt) {
                options = `ssl=true&${txt}&retryWrites=true&w=majority`;
            }
        } catch {}

        let dbName = rest.split('?')[0];
        if (!dbName || dbName === '/') {
            dbName = '/url-shortner-db';
        }

        return `mongodb://${user}:${pass}@${nodes}${dbName}?${options}`;
    } catch (e) {
        console.error("DNS fallback resolution error:", e.message);
        return null;
    }
};

// Connect to MongoDB Atlas with fallback
const connectDB = async () => {
    const primaryUrl = process.env.DATABASE_URL;
    const localUrl = 'mongodb://127.0.0.1:27017/url-shortner-db';

    if (primaryUrl) {
        try {
            const hostInfo = primaryUrl.split('@').pop() || primaryUrl;
            console.log(`Connecting to MongoDB Atlas (${hostInfo.split('?')[0]})...`);
            await mongoose.connect(primaryUrl, {
                serverSelectionTimeoutMS: 5000,
                socketTimeoutMS: 45000
            });
            console.log("Connected to MongoDB Atlas database successfully!");
            return;
        } catch (err) {
            console.error("Primary MongoDB connection attempt failed:", err.message);

            if (primaryUrl.startsWith('mongodb+srv://') && err.message.includes('querySrv')) {
                console.log("Detected querySrv ECONNREFUSED in Node.js. Translating SRV using system DNS...");
                const resolvedUrl = await resolveSrvFallback(primaryUrl);
                if (resolvedUrl) {
                    try {
                        console.log("Connecting via resolved replica set nodes...");
                        await mongoose.connect(resolvedUrl, {
                            serverSelectionTimeoutMS: 5000,
                            socketTimeoutMS: 45000
                        });
                        console.log("Connected to MongoDB Atlas database via resolved replica set successfully!");
                        return;
                    } catch (resolvedErr) {
                        console.error("Connection via resolved nodes failed:", resolvedErr.message);
                    }
                }
            }

            if (!primaryUrl.includes('127.0.0.1') && !primaryUrl.includes('localhost')) {
                console.log("Attempting fallback to local MongoDB...");
                try {
                    await mongoose.connect(localUrl, {
                        serverSelectionTimeoutMS: 5000,
                        socketTimeoutMS: 45000
                    });
                    console.log("Connected to local MongoDB database as fallback!");
                    return;
                } catch (localErr) {
                    console.error("Local MongoDB fallback also failed:", localErr.message);
                }
            }
        }
    } else {
        try {
            await mongoose.connect(localUrl, { serverSelectionTimeoutMS: 5000 });
            console.log("Connected to local MongoDB database!");
        } catch (e) {
            console.error("MongoDB connection error:", e.message);
        }
    }
};

connectDB();

const urlSchema = new Schema({
    originalUrl: {
        type: String,
        required: true,
        index: true,
    },
    shortCode: {
        type: String,
        required: true,
        unique: true,
        sparse: true,
    },
    userId: {
        type: String,
        required: true,
        index: true,
    },
    clicks: {
        type: Number,
        default: 0,
    },
    createdAt: {
        type: Date,
        default: Date.now,
    }
});

// Composite unique index: ensures each user has unique links (same link twice for 1 user returns existing; separate users get unique links)
urlSchema.index({ originalUrl: 1, userId: 1 }, { unique: true });

const Url = model('Url', urlSchema);

// Synchronize indexes and drop legacy global unique index if it exists in Atlas
mongoose.connection.on('connected', async () => {
    try {
        const indexes = await Url.collection.indexes().catch(() => []);
        const hasLegacy = indexes.some(idx => idx.name === 'originalUrl_1');
        if (hasLegacy) {
            console.log("Dropping legacy global originalUrl_1 unique index to allow per-user unique links...");
            await Url.collection.dropIndex('originalUrl_1').catch(() => {});
        }
        await Url.syncIndexes().catch(() => {});
    } catch (e) {
        console.warn("Index check:", e.message);
    }
});

// Helper function to resolve the active base URL
const getBaseUrl = (req) => {
    if (process.env.BASE_URL) {
        return process.env.BASE_URL.replace(/\/$/, '');
    }
    const host = req.get('host');
    const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    return `${protocol}://${host}`;
};

// Health check endpoint
app.get('/api/health', (req, res) => {
    const states = ['Disconnected', 'Connected', 'Connecting', 'Disconnecting'];
    const dbState = states[mongoose.connection.readyState] || 'Unknown';
    res.status(200).json({
        status: 'ok',
        uptime: process.uptime(),
        database: {
            state: dbState,
            connected: mongoose.connection.readyState === 1
        }
    });
});

// Shorten URL endpoint
app.post('/api/short', async (req, res) => {
    let originalUrl = '';
    try {
        const userId = req.headers['x-user-id'] || req.body?.userId;
        if (!userId) {
            return res.status(400).json({ message: "User ID is required" });
        }

        let inputUrl = req.body?.originalUrl;
        if (!inputUrl || typeof inputUrl !== 'string' || !inputUrl.trim()) {
            return res.status(400).json({ message: "Original URL is required" });
        }

        originalUrl = inputUrl.trim();

        // Auto-prepend https:// if protocol is missing
        if (!/^https?:\/\//i.test(originalUrl)) {
            originalUrl = `https://${originalUrl}`;
        }

        if (!isURL(originalUrl, { require_protocol: true })) {
            return res.status(400).json({
                message: "Invalid URL. Please enter a valid web address (e.g., https://example.com)"
            });
        }

        // Normalize URL (strip trailing slash and lowercase hostname for uniform matching)
        try {
            const parsed = new URL(originalUrl);
            parsed.hostname = parsed.hostname.toLowerCase();
            if (parsed.pathname === '/' && !parsed.search && !parsed.hash) {
                originalUrl = `${parsed.protocol}//${parsed.host}`;
            } else {
                originalUrl = parsed.toString().replace(/\/$/, '');
            }
        } catch {}

        if (mongoose.connection.readyState !== 1) {
            return res.status(503).json({
                message: "Database connection unavailable. Please check your network and Atlas configuration."
            });
        }

        // Check if THIS specific user has already shortened this URL
        const existingUrl = await Url.findOne({ originalUrl, userId });
        if (existingUrl) {
            const baseUrl = getBaseUrl(req);
            const myUrl = `${baseUrl}/${existingUrl.shortCode}`;
            const qrCodeImg = await QRCode.toDataURL(myUrl, {
                margin: 2,
                width: 300,
                color: { dark: '#1e293b', light: '#ffffff' }
            });

            return res.status(200).json({
                message: "This link was already shortened. Here is your existing short link.",
                isExisting: true,
                shortUrl: myUrl,
                shortCode: existingUrl.shortCode,
                originalUrl: existingUrl.originalUrl,
                qrCodeImg
            });
        }

        // User does not have this URL yet -> Generate brand new unique shortCode for this user
        const shortCode = nanoid(7);
        const url = new Url({
            originalUrl,
            shortCode,
            userId
        });
        await url.save();

        const baseUrl = getBaseUrl(req);
        const myUrl = `${baseUrl}/${shortCode}`;
        const qrCodeImg = await QRCode.toDataURL(myUrl, {
            margin: 2,
            width: 300,
            color: { dark: '#1e293b', light: '#ffffff' }
        });

        res.status(200).json({
            message: "URL shortened successfully",
            isExisting: false,
            shortUrl: myUrl,
            shortCode,
            originalUrl,
            qrCodeImg
        });
    } catch (error) {
        // Concurrency safeguard for duplicate key error code 11000 on (originalUrl, userId)
        if (error.code === 11000 && originalUrl) {
            try {
                const userId = req.headers['x-user-id'] || req.body?.userId;
                const existingUrl = await Url.findOne({ originalUrl, userId });
                if (existingUrl) {
                    const baseUrl = getBaseUrl(req);
                    const myUrl = `${baseUrl}/${existingUrl.shortCode}`;
                    const qrCodeImg = await QRCode.toDataURL(myUrl, {
                        margin: 2,
                        width: 300,
                        color: { dark: '#1e293b', light: '#ffffff' }
                    });

                    return res.status(200).json({
                        message: "This link was already shortened. Here is your existing short link.",
                        isExisting: true,
                        shortUrl: myUrl,
                        shortCode: existingUrl.shortCode,
                        originalUrl: existingUrl.originalUrl,
                        qrCodeImg
                    });
                }
            } catch (findErr) {
                console.error("Error finding duplicate key:", findErr);
            }
        }

        console.error("Error in /api/short:", error);
        res.status(500).json({ message: "Server error", error: error.message });
    }
});

// Get shortened links for current user only
app.get('/api/links', async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.query?.userId;
        if (!userId) {
            // Unidentified user cannot browse other users' links
            return res.status(200).json({ links: [] });
        }
        if (mongoose.connection.readyState !== 1) {
            return res.status(200).json({ links: [] });
        }

        const links = await Url.find({ userId }).sort({ createdAt: -1 }).limit(100);

        const baseUrl = getBaseUrl(req);
        const enriched = await Promise.all(links.map(async (doc) => {
            const shortUrl = `${baseUrl}/${doc.shortCode}`;
            const qrCodeImg = await QRCode.toDataURL(shortUrl, {
                margin: 2,
                width: 300,
                color: { dark: '#1e293b', light: '#ffffff' }
            });
            return {
                id: doc._id,
                shortUrl,
                shortCode: doc.shortCode,
                originalUrl: doc.originalUrl,
                clicks: doc.clicks || 0,
                createdAt: doc.createdAt,
                qrCodeImg
            };
        }));
        res.status(200).json({ links: enriched });
    } catch (e) {
        console.error("Error fetching links:", e);
        res.status(500).json({ message: "Failed to fetch links" });
    }
});

// Delete a shortened link for the current user
app.delete('/api/links/:shortCode', async (req, res) => {
    try {
        const { shortCode } = req.params;
        const userId = req.headers['x-user-id'] || req.query?.userId;

        if (userId) {
            await Url.deleteOne({ shortCode, userId });
        } else {
            await Url.deleteOne({ shortCode });
        }

        res.status(200).json({ message: "Link removed successfully", shortCode });
    } catch (e) {
        console.error("Error deleting link:", e);
        res.status(500).json({ message: "Failed to delete link" });
    }
});

// Clear all links for the current user
app.delete('/api/links', async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.query?.userId;
        if (!userId) {
            return res.status(400).json({ message: "User ID is required" });
        }
        await Url.deleteMany({ userId });
        res.status(200).json({ message: "All links cleared successfully" });
    } catch (e) {
        console.error("Error clearing links:", e);
        res.status(500).json({ message: "Failed to clear links" });
    }
});

// Redirect shortCode to destination or 404 page
app.get('/:shortCode', async (req, res) => {
    try {
        const { shortCode } = req.params;
        const url = await Url.findOne({ shortCode });

        if (url) {
            url.clicks = (url.clicks || 0) + 1;
            await url.save();
            return res.redirect(url.originalUrl);
        } else {
            const frontendUrl = process.env.FRONTEND_URL || (req.get('host')?.includes('localhost') ? 'http://localhost:5173' : '');
            const targetUrl = frontendUrl
                ? `${frontendUrl.replace(/\/$/, '')}/404?code=${encodeURIComponent(shortCode)}`
                : `/404?code=${encodeURIComponent(shortCode)}`;
            return res.redirect(targetUrl);
        }
    } catch (error) {
        console.error("Error in /:shortCode:", error);
        res.status(500).json({ message: "Server error" });
    }
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
