import nodemailer from 'nodemailer';

export async function sendEmail({ recipientEmail, subject, body, settings }) {
  const mode = settings?.mode || 'smtp'; // 'smtp', 'resend', 'sendgrid'
  
  if (mode === 'resend') {
    return await sendViaResend({ recipientEmail, subject, body, config: settings.resend });
  } else if (mode === 'sendgrid') {
    return await sendViaSendGrid({ recipientEmail, subject, body, config: settings.sendgrid });
  } else {
    // Default SMTP (either configured or Ethereal test inbox)
    return await sendViaSmtp({ recipientEmail, subject, body, config: settings.smtp });
  }
}

async function sendViaSmtp({ recipientEmail, subject, body, config }) {
  let transporter;
  let fromString = '"Lead Outreach" <no-reply@example.com>';

  // Use configured SMTP settings if present and active
  if (config && config.host && config.user) {
    transporter = nodemailer.createTransport({
      host: config.host,
      port: parseInt(config.port) || 587,
      secure: config.secure === true || config.port === '465',
      auth: {
        user: config.user,
        pass: config.pass,
      },
    });
    const senderName = config.senderName || 'Lead Outreach';
    const senderEmail = config.senderEmail || config.user;
    fromString = `"${senderName}" <${senderEmail}>`;
  } else {
    // Fallback: Generate an Ethereal SMTP account on-the-fly for developer demo!
    console.log('Generating Ethereal SMTP test account for outreach demo...');
    const testAccount = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    fromString = `"${testAccount.user}" <${testAccount.user}>`;
  }

  const htmlContent = body.replace(/\n/g, '<br>');
  
  const info = await transporter.sendMail({
    from: fromString,
    to: recipientEmail,
    subject: subject,
    text: body,
    html: `
      <div style="font-family: sans-serif; padding: 20px; line-height: 1.6; color: #333;">
        ${htmlContent}
      </div>
    `,
  });

  const testUrl = nodemailer.getTestMessageUrl(info);
  
  return {
    success: true,
    messageId: info.messageId,
    testUrl: testUrl || null,
    provider: config && config.host ? 'SMTP' : 'Ethereal (Demo)'
  };
}

async function sendViaResend({ recipientEmail, subject, body, config }) {
  if (!config || !config.apiKey) {
    throw new Error('Resend API Key is missing. Please configure it in Settings.');
  }

  const fromEmail = config.senderEmail || 'onboarding@resend.dev';
  const fromName = config.senderName || 'Lead Outreach';
  const htmlContent = body.replace(/\n/g, '<br>');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: `"${fromName}" <${fromEmail}>`,
      to: [recipientEmail],
      subject: subject,
      html: `
        <div style="font-family: sans-serif; padding: 20px; line-height: 1.6; color: #333;">
          ${htmlContent}
        </div>
      `
    })
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || `Resend Error: Code ${response.status}`);
  }

  return {
    success: true,
    messageId: data.id,
    provider: 'Resend'
  };
}

async function sendViaSendGrid({ recipientEmail, subject, body, config }) {
  if (!config || !config.apiKey) {
    throw new Error('SendGrid API Key is missing. Please configure it in Settings.');
  }

  const fromEmail = config.senderEmail;
  if (!fromEmail) {
    throw new Error('SendGrid requires a verified Sender Email. Please configure it in Settings.');
  }
  const fromName = config.senderName || 'Lead Outreach';
  const htmlContent = body.replace(/\n/g, '<br>');

  const response = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      personalizations: [
        {
          to: [{ email: recipientEmail }]
        }
      ],
      from: {
        email: fromEmail,
        name: fromName
      },
      subject: subject,
      content: [
        {
          type: 'text/html',
          value: `
            <div style="font-family: sans-serif; padding: 20px; line-height: 1.6; color: #333;">
              ${htmlContent}
            </div>
          `
        }
      ]
    })
  });

  if (!response.ok) {
    let errorMessage = `SendGrid Error: Code ${response.status}`;
    try {
      const data = await response.json();
      if (data && data.errors && data.errors.length > 0) {
        errorMessage = data.errors.map(e => e.message).join(', ');
      }
    } catch (e) {
      // ignore JSON parse error
    }
    throw new Error(errorMessage);
  }

  return {
    success: true,
    provider: 'SendGrid'
  };
}
