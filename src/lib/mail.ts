import nodemailer from "nodemailer";

const getTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: false, // true for 465, false for other ports
    auth: {
      user: process.env.SMTP_USER || "sahilnimje39@gmail.com",
      pass: process.env.SMTP_PASS || "bkrbpfvickmuwoyb",
    },
  });
};

const FROM_EMAIL = process.env.SMTP_FROM || "sahilnimje39@gmail.com";

function getBaseTemplate(title: string, contentHtml: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #f8fafc;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      background-color: #f8fafc;
      padding: 40px 20px;
      box-sizing: border-box;
    }
    .container {
      max-width: 600px;
      margin: 0 auto;
      background-color: #ffffff;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
      border: 1px solid #e2e8f0;
    }
    .header {
      background: linear-gradient(135deg, #1e1b4b 0%, #312e81 100%);
      padding: 32px;
      text-align: center;
    }
    .logo-container {
      display: inline-flex;
      align-items: center;
      gap: 12px;
    }
    .logo-box {
      width: 40px;
      height: 40px;
      background-color: #6366f1;
      border-radius: 10px;
      display: inline-block;
      vertical-align: middle;
      line-height: 40px;
      color: #ffffff;
      font-weight: bold;
      font-size: 20px;
      text-align: center;
    }
    .brand-name {
      color: #ffffff;
      font-size: 24px;
      font-weight: 800;
      display: inline-block;
      vertical-align: middle;
      margin-left: 10px;
      letter-spacing: -0.5px;
    }
    .content {
      padding: 40px 32px;
      color: #334155;
    }
    .title {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin-top: 0;
      margin-bottom: 16px;
      letter-spacing: -0.3px;
    }
    .text {
      font-size: 16px;
      line-height: 26px;
      color: #475569;
      margin-bottom: 24px;
    }
    .otp-card {
      background-color: #f5f3ff;
      border: 1px solid #ddd6fe;
      border-radius: 12px;
      padding: 24px;
      text-align: center;
      margin: 32px 0;
    }
    .otp-code {
      font-size: 38px;
      font-weight: 800;
      letter-spacing: 6px;
      color: #4f46e5;
      margin: 0;
      font-family: 'Courier New', Courier, monospace;
    }
    .otp-expiry {
      font-size: 13px;
      color: #6d28d9;
      margin-top: 8px;
      font-weight: 600;
    }
    .security-notice {
      background-color: #fef2f2;
      border-left: 4px solid #ef4444;
      border-radius: 4px;
      padding: 16px;
      margin-top: 32px;
      font-size: 14px;
      color: #991b1b;
      line-height: 22px;
    }
    .security-title {
      font-weight: 700;
      margin-bottom: 4px;
    }
    .footer {
      background-color: #f1f5f9;
      padding: 24px 32px;
      text-align: center;
      border-top: 1px solid #e2e8f0;
      font-size: 12px;
      color: #64748b;
      line-height: 18px;
    }
    .footer-links a {
      color: #4f46e5;
      text-decoration: none;
      font-weight: 500;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      <div class="header">
        <div class="logo-container">
          <div class="logo-box">T</div>
          <span class="brand-name">Teams Hub</span>
        </div>
      </div>
      <div class="content">
        ${contentHtml}
      </div>
      <div class="footer">
        <p>This is an automated security email from Teams Hub Collaboration Platform.</p>
        <p class="footer-links">
          Need help? <a href="mailto:support@teamshub.local">Contact Support</a>
        </p>
        <p>&copy; ${new Date().getFullYear()} Teams Hub. All rights reserved.</p>
      </div>
    </div>
  </div>
</body>
</html>
`;
}

export async function sendOTPEmail(email: string, otpCode: string, expiryMinutes: number = 5) {
  const transporter = getTransporter();
  const title = "Verification Code";
  
  const content = `
    <h2 class="title">Two-Factor Authentication Code</h2>
    <p class="text">Hello,</p>
    <p class="text">We received a request to access your Teams Hub account. Use the verification code below to complete the sign-in process.</p>
    
    <div class="otp-card">
      <p class="otp-code">${otpCode}</p>
      <p class="otp-expiry">Expires in ${expiryMinutes} minutes</p>
    </div>
    
    <div class="security-notice">
      <div class="security-title">Security Reminder</div>
      <div>If you did not attempt to sign in to your account, please ignore this email. Someone else may have entered your email address by mistake. Your account security is our top priority.</div>
    </div>
  `;
  
  const html = getBaseTemplate(title, content);
  
  await transporter.sendMail({
    from: `"Teams Hub Security" <${FROM_EMAIL}>`,
    to: email,
    subject: `[Teams Hub] ${otpCode} is your verification code`,
    html,
  });
}

export async function sendPasswordResetEmail(email: string, otpCode: string, expiryMinutes: number = 5) {
  const transporter = getTransporter();
  const title = "Password Reset Request";
  
  const content = `
    <h2 class="title">Reset Your Password</h2>
    <p class="text">Hello,</p>
    <p class="text">We received a request to reset the password for your Teams Hub account. Enter the verification code below to authorize the password reset.</p>
    
    <div class="otp-card">
      <p class="otp-code">${otpCode}</p>
      <p class="otp-expiry">Expires in ${expiryMinutes} minutes</p>
    </div>
    
    <div class="security-notice">
      <div class="security-title">Security Reminder</div>
      <div>If you did not request a password reset, please ignore this email and verify your account settings. Your password will remain unchanged.</div>
    </div>
  `;
  
  const html = getBaseTemplate(title, content);
  
  await transporter.sendMail({
    from: `"Teams Hub Security" <${FROM_EMAIL}>`,
    to: email,
    subject: `[Teams Hub] ${otpCode} is your password reset code`,
    html,
  });
}

export async function sendSecurityAlertEmail(
  email: string,
  alertTitle: string,
  alertDescription: string,
  details?: { ipAddress?: string | null; deviceInfo?: string | null }
) {
  const transporter = getTransporter();
  const title = "Security Alert";
  
  let detailsHtml = "";
  if (details && (details.ipAddress || details.deviceInfo)) {
    detailsHtml = `
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0; font-size: 14px; color: #475569;">
        <p style="margin: 0 0 8px 0; font-weight: bold; color: #0f172a;">Activity Details:</p>
        ${details.ipAddress ? `<p style="margin: 0 0 4px 0;"><strong>IP Address:</strong> ${details.ipAddress}</p>` : ""}
        ${details.deviceInfo ? `<p style="margin: 0;"><strong>Device/Browser:</strong> ${details.deviceInfo}</p>` : ""}
      </div>
    `;
  }
  
  const content = `
    <h2 class="title" style="color: #991b1b;">${alertTitle}</h2>
    <p class="text">Hello,</p>
    <p class="text">${alertDescription}</p>
    
    ${detailsHtml}
    
    <div class="security-notice">
      <div class="security-title">Important Security Alert</div>
      <div>If this activity was not initiated by you, please reset your password immediately and contact your administrator to protect your account from unauthorized access.</div>
    </div>
  `;
  
  const html = getBaseTemplate(title, content);
  
  await transporter.sendMail({
    from: `"Teams Hub Security" <${FROM_EMAIL}>`,
    to: email,
    subject: `[Teams Hub] Security Alert: ${alertTitle}`,
    html,
  });
}
