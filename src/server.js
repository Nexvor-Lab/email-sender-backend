import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { generateDemoLeads, scrapeLeads } from './scraper.js';
import { sendEmail } from './emailService.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Enable CORS for frontend requests
app.use(cors());
app.use(express.json());

// In-memory store for active logs clients (SSE)
const logClients = new Map();

// In-memory store for global settings (can be overridden by the frontend Settings Panel)
let currentSettings = {
  mode: process.env.EMAIL_MODE || 'smtp', // 'smtp' | 'resend' | 'sendgrid'
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: process.env.SMTP_PORT || '587',
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    senderName: process.env.SMTP_SENDER_NAME || 'Lead Outreach',
    senderEmail: process.env.SMTP_SENDER_EMAIL || ''
  },
  resend: {
    apiKey: process.env.RESEND_API_KEY || '',
    senderName: process.env.RESEND_SENDER_NAME || 'Lead Outreach',
    senderEmail: process.env.RESEND_SENDER_EMAIL || 'onboarding@resend.dev'
  },
  sendgrid: {
    apiKey: process.env.SENDGRID_API_KEY || '',
    senderName: process.env.SENDGRID_SENDER_NAME || 'Lead Outreach',
    senderEmail: process.env.SENDGRID_SENDER_EMAIL || ''
  }
};

// SSE Logs Streaming Endpoint
app.get('/api/logs/stream', (req, res) => {
  const { sessionId } = req.query;
  
  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required for log streaming' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  
  // CORS header for SSE is important
  res.setHeader('Access-Control-Allow-Origin', '*');

  logClients.set(sessionId, res);
  
  // Send initial connection event
  sendEventLog(sessionId, 'Log stream connected. Ready to crawl...');

  req.on('close', () => {
    logClients.delete(sessionId);
  });
});

// Helper to push logs to a specific client
function sendEventLog(sessionId, message) {
  const client = logClients.get(sessionId);
  if (client) {
    const payload = {
      timestamp: new Date().toLocaleTimeString(),
      message
    };
    client.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}

// Search Leads Endpoint
app.post('/api/search', async (req, res) => {
  const { sessionId, focusArea, emailSubject, emailMessageBody, maxLeads, mode } = req.body;

  if (!focusArea) {
    return res.status(400).json({ error: 'Focus Area/Niche is required' });
  }

  const limit = parseInt(maxLeads) || 5;

  try {
    if (mode === 'demo') {
      sendEventLog(sessionId, `[Demo Mode] Initializing lead generation for "${focusArea}"...`);
      
      // Simulate live crawling for beautiful visual effect in logs
      const logs = [
        'Searching DuckDuckGo HTML for niches...',
        `Found ${limit} match results in the directory.`,
        'Extracting company web domains...',
        'Crawling websites: contact info, email structure, footer links...',
        'Scraped company websites and parsed template subject & body.',
        'All matches generated successfully! Populating table...'
      ];

      for (let i = 0; i < logs.length; i++) {
        await new Promise(resolve => setTimeout(resolve, 600));
        sendEventLog(sessionId, `[Demo Mode] ${logs[i]}`);
      }

      const leads = generateDemoLeads(focusArea, emailSubject, emailMessageBody, limit);
      return res.json({ leads });
    } else {
      // Real scraping using Puppeteer
      const leads = await scrapeLeads(
        focusArea, 
        emailSubject, 
        emailMessageBody, 
        limit, 
        (msg) => sendEventLog(sessionId, msg)
      );
      return res.json({ leads });
    }
  } catch (error) {
    console.error('Search Error:', error);
    sendEventLog(sessionId, `[Critical Error] Scraping failed: ${error.message}`);
    return res.status(500).json({ error: error.message });
  }
});

// Send Single Email Endpoint
app.post('/api/send-email', async (req, res) => {
  const { recipientEmail, subject, body, settings } = req.body;

  if (!recipientEmail || !subject || !body) {
    return res.status(400).json({ error: 'recipientEmail, subject, and body are required' });
  }

  // Use settings passed from frontend, otherwise fall back to server state
  const activeSettings = settings || currentSettings;

  try {
    const result = await sendEmail({
      recipientEmail,
      subject,
      body,
      settings: activeSettings
    });

    return res.json({ success: true, result });
  } catch (error) {
    console.error('Email Delivery Error:', error);
    return res.status(500).json({ error: error.message });
  }
});

// Settings Getter and Setter Endpoints
app.get('/api/settings', (req, res) => {
  // Return settings (obscure API keys / password for basic security if needed,
  // but since it's local developer environment we can send them, or return empty if not set)
  res.json(currentSettings);
});

app.post('/api/settings', (req, res) => {
  currentSettings = { ...currentSettings, ...req.body };
  res.json({ success: true, settings: currentSettings });
});

// Start the server
app.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
});
