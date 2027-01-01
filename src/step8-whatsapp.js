/**
 * Free, manual WhatsApp sharing for the local NEXUS AI demo.
 * A wa.me draft does NOT deliver an OTP: Admin must review the chat and press Send.
 * NEVER put API credentials in a browser bundle. Real delivery needs a secure server.
 */
import {normalizePhone,checkPhone} from './step8-auth.js';

export function whatsAppDraftUrl(phone,message){
 const normalized=normalizePhone(phone);
 if(!checkPhone(normalized)||!String(message||'').trim())return null;
 return `https://wa.me/${normalized}?text=${encodeURIComponent(String(message))}`;
}

export function parentActivationMessage({code}){
 return `NEXUS AI - Parent Activation\nYour one-time setup code: ${String(code||'').trim().toUpperCase()}\nOpen Parent Activation, enter your registered phone number and this code, and set your password. This code works once until cancelled or replaced. Do not share it.`;
}

export function passwordResetMessage({code,role}){
 const kind=role==='parent'?'Parent':'Student';
 return `NEXUS AI - ${kind} Password Reset\nYour one-time reset code: ${String(code||'').trim().toUpperCase()}\nOpen Forgot Password in NEXUS AI, enter the registered ${role==='parent'?'parent mobile number':'student username'}, this code and your new password. The code works once. Keep it private.`;
}
