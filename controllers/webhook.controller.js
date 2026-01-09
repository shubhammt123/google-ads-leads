const fs = require('fs').promises;
const path = require('path');

// JSON file path
const LEADS_FILE = path.join(__dirname, '../data/google-ads-leads.json');

/**
 * Main Webhook Handler - Google Ads se data receive karega
 */
const receiveWebhook = async (req, res) => {
  try {
    console.log('📩 Google Ads Webhook received');
    console.log('Body:', JSON.stringify(req.body, null, 2));

    // Step 1: Validate google_key (Google's security mechanism)
    const incomingGoogleKey = req.body.google_key;
    const expectedGoogleKey = process.env.GOOGLE_ADS_WEBHOOK_SECRET;

    if (!incomingGoogleKey || incomingGoogleKey !== expectedGoogleKey) {
      console.warn('⚠️ Invalid google_key from IP:', req.ip);
      return res.status(401).json({
        message: "Invalid google_key - Unauthorized request"
      });
    }

    // Step 2: Validate required fields
    if (!req.body.lead_id) {
      console.warn('⚠️ Missing lead_id in request');
      return res.status(400).json({
        message: "Missing required field: lead_id"
      });
    }

    // Step 3: Extract and structure lead data
    const leadData = extractLeadData(req.body);

    // Step 4: Load existing leads
    let allLeads = await loadLeads();

    // Step 5: Check for duplicate (Google ka recommendation)
    const isDuplicate = allLeads.some(lead => lead.lead_id === leadData.lead_id);
    
    if (isDuplicate) {
      console.log(`⚠️ Duplicate lead: ${leadData.lead_id}`);
      // Google expects 200 even for duplicates
      return res.status(200).json({
        success: true,
        message: "Lead already processed (duplicate)",
        lead_id: leadData.lead_id
      });
    }

    // Step 6: Save new lead
    allLeads.push(leadData);
    await saveLeads(allLeads);

    console.log(`✅ Lead saved! ID: ${leadData.lead_id}`);
    console.log(`📧 Email: ${leadData.email}`);
    console.log(`📱 Phone: ${leadData.phone}`);
    console.log(`👤 Name: ${leadData.full_name}`);

    // Step 7: Success response (200 is mandatory for Google)
    return res.status(200).json({
      success: true,
      message: "Lead received and saved successfully",
      lead_id: leadData.lead_id
    });

  } catch (error) {
    console.error('❌ Webhook Error:', error);
    
    // 5XX errors are retryable by Google
    return res.status(500).json({
      message: "Internal server error - will retry"
    });
  }
};

/**
 * Get all leads with pagination
 */
const getAllLeads = async (req, res) => {
  try {
    const allLeads = await loadLeads();

    // Pagination
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const startIndex = (page - 1) * limit;
    const endIndex = page * limit;

    // Filter by campaign_id (optional)
    let filteredLeads = allLeads;
    if (req.query.campaign_id) {
      filteredLeads = allLeads.filter(
        lead => lead.campaign_id == req.query.campaign_id
      );
    }

    // Sort by received_at (newest first)
    filteredLeads.sort((a, b) => 
      new Date(b.received_at) - new Date(a.received_at)
    );

    const paginatedLeads = filteredLeads.slice(startIndex, endIndex);

    res.json({
      success: true,
      total: filteredLeads.length,
      page: page,
      limit: limit,
      totalPages: Math.ceil(filteredLeads.length / limit),
      leads: paginatedLeads
    });

  } catch (error) {
    console.error('Error getting leads:', error);
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * Get single lead by lead_id
 */
const getLeadById = async (req, res) => {
  try {
    const { lead_id } = req.params;
    const allLeads = await loadLeads();

    const lead = allLeads.find(l => l.lead_id === lead_id);

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: 'Lead not found'
      });
    }

    res.json({
      success: true,
      lead: lead
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * Delete a lead
 */
const deleteLead = async (req, res) => {
  try {
    const { lead_id } = req.params;
    let allLeads = await loadLeads();

    const initialLength = allLeads.length;
    allLeads = allLeads.filter(l => l.lead_id !== lead_id);

    if (allLeads.length === initialLength) {
      return res.status(404).json({
        success: false,
        message: 'Lead not found'
      });
    }

    await saveLeads(allLeads);

    res.json({
      success: true,
      message: 'Lead deleted successfully',
      lead_id: lead_id
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * Get statistics
 */
const getStats = async (req, res) => {
  try {
    const allLeads = await loadLeads();

    // Group by campaign
    const byCampaign = {};
    allLeads.forEach(lead => {
      const campaignId = lead.campaign_id || 'unknown';
      if (!byCampaign[campaignId]) {
        byCampaign[campaignId] = {
          campaign_id: campaignId,
          campaign_name: lead.campaign_name || 'Unknown Campaign',
          count: 0
        };
      }
      byCampaign[campaignId].count++;
    });

    // Get recent leads (last 24 hours)
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentLeads = allLeads.filter(
      lead => new Date(lead.received_at) > oneDayAgo
    );

    res.json({
      success: true,
      stats: {
        total_leads: allLeads.length,
        leads_last_24h: recentLeads.length,
        campaigns: Object.values(byCampaign),
        latest_lead: allLeads.length > 0 ? allLeads[allLeads.length - 1] : null
      }
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * Helper: Extract lead data from Google Ads webhook payload
 */
function extractLeadData(webhookPayload) {
  const leadData = {
    // Google Ads metadata
    lead_id: webhookPayload.lead_id || '',
    form_id: webhookPayload.form_id || null,
    campaign_id: webhookPayload.campaign_id || null,
    campaign_name: webhookPayload.campaign_name || '',
    adgroup_id: webhookPayload.adgroup_id || null,
    creative_id: webhookPayload.creative_id || null,
    asset_group_id: webhookPayload.asset_group_id || null,
    gcl_id: webhookPayload.gcl_id || '',
    google_key: webhookPayload.google_key || '',
    api_version: webhookPayload.api_version || '',
    is_test: webhookPayload.is_test || false,
    lead_stage: webhookPayload.lead_stage || '',
    lead_submit_time: webhookPayload.lead_submit_time || '',
    
    // User information fields
    full_name: '',
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    postal_code: '',
    company_name: '',
    job_title: '',
    work_email: '',
    work_phone: '',
    street_address: '',
    city: '',
    region: '',
    country: '',
    
    // Custom fields storage
    custom_fields: {},
    
    // Metadata
    received_at: new Date().toISOString(),
    raw_payload: webhookPayload
  };

  // Parse user_column_data array
  if (webhookPayload.user_column_data && Array.isArray(webhookPayload.user_column_data)) {
    webhookPayload.user_column_data.forEach(field => {
      const columnId = field.column_id;
      const value = field.string_value || '';

      // Map to standard fields based on column_id
      switch(columnId) {
        case 'FULL_NAME':
          leadData.full_name = value;
          break;
        case 'FIRST_NAME':
          leadData.first_name = value;
          break;
        case 'LAST_NAME':
          leadData.last_name = value;
          break;
        case 'EMAIL':
          leadData.email = value;
          break;
        case 'PHONE_NUMBER':
          leadData.phone = value;
          break;
        case 'POSTAL_CODE':
          leadData.postal_code = value;
          break;
        case 'COMPANY_NAME':
          leadData.company_name = value;
          break;
        case 'JOB_TITLE':
          leadData.job_title = value;
          break;
        case 'WORK_EMAIL':
          leadData.work_email = value;
          break;
        case 'WORK_PHONE':
          leadData.work_phone = value;
          break;
        case 'STREET_ADDRESS':
          leadData.street_address = value;
          break;
        case 'CITY':
          leadData.city = value;
          break;
        case 'REGION':
          leadData.region = value;
          break;
        case 'COUNTRY':
          leadData.country = value;
          break;
        
        // All other fields go to custom_fields
        default:
          leadData.custom_fields[columnId] = {
            column_name: field.column_name || columnId,
            value: value
          };
      }
    });
  }

  return leadData;
}

/**
 * Helper: Load leads from JSON file
 */
async function loadLeads() {
  try {
    // Ensure data directory exists
    const dataDir = path.join(__dirname, '../data');
    try {
      await fs.access(dataDir);
    } catch {
      await fs.mkdir(dataDir, { recursive: true });
    }

    // Read file
    const fileContent = await fs.readFile(LEADS_FILE, 'utf8');
    return JSON.parse(fileContent);
  } catch (error) {
    // File doesn't exist, return empty array
    if (error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

/**
 * Helper: Save leads to JSON file
 */
async function saveLeads(leads) {
  const dataDir = path.join(__dirname, '../data');
  
  // Ensure directory exists
  try {
    await fs.access(dataDir);
  } catch {
    await fs.mkdir(dataDir, { recursive: true });
  }

  // Write to file
  await fs.writeFile(
    LEADS_FILE,
    JSON.stringify(leads, null, 2),
    'utf8'
  );
}

module.exports = {
  receiveWebhook,
  getAllLeads,
  getLeadById,
  deleteLead,
  getStats
};