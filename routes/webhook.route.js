const express = require('express');
const router = express.Router();
const googleAdsController = require('../controllers/webhook.controller');

// Main webhook endpoint - Google Ads yahaan POST request bhejega
router.post('/webhook', googleAdsController.receiveWebhook);

// Get all leads (with pagination)
router.get('/leads', googleAdsController.getAllLeads);

// Get single lead by lead_id
router.get('/leads/:lead_id', googleAdsController.getLeadById);

// Delete a lead (optional)
router.delete('/leads/:lead_id', googleAdsController.deleteLead);

// Test endpoint - Check if webhook is working
router.get('/webhook', (req, res) => {
  res.json({
    success: true,
    message: 'Google Ads Webhook endpoint is active',
    endpoint: '/api/google-ads/webhook',
    method: 'POST',
    timestamp: new Date().toISOString()
  });
});

// Get webhook stats
router.get('/stats', googleAdsController.getStats);

module.exports = router;