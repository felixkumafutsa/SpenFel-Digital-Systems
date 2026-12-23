import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { AlertCircle, CheckCircle2, Loader2, MessageCircle, Send, X } from 'lucide-react';
import { db } from '../firebase';

export default function CourseEnquiryModal({ course, isOpen, onClose }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', organization: '', deliveryMode: course?.deliveryMode || 'in_person', message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  if (!isOpen || !course) return null;

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const trackName = course.programArea === 'stem-robotics' ? 'STEM & Robotics' : 'Digital Skills Lab';
  const enquiryText = `Hello SpenFel Academy ${trackName}, my name is ${form.name || 'a prospective learner'}. I would like to enquire about ${course.title}. Preferred delivery: ${form.deliveryMode}.`;
  const whatsappUrl = `https://wa.me/265997473256?text=${encodeURIComponent(enquiryText)}`;
  const emailUrl = () => {
    const subject = encodeURIComponent(`SpenFel Academy programme enquiry: ${course.title} - ${form.name}`);
    const body = encodeURIComponent(`Programme: ${course.title}\nName: ${form.name}\nEmail: ${form.email}\nPhone: ${form.phone}\nOrganisation: ${form.organization || 'Individual'}\nPreferred delivery: ${form.deliveryMode}\n\nMessage:\n${form.message || 'No additional note'}`);
    return `mailto:support@spenfeldigtal.com?subject=${subject}&body=${body}`;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setStatus({ type: '', text: '' });

    if (!db) {
      window.location.href = emailUrl();
      setStatus({ type: 'success', text: 'Your email application is opening so you can send this enquiry to SpenFel.' });
      setSubmitting(false);
      return;
    }

    const note = [
      `Organisation: ${form.organization.trim() || 'Individual'}`,
      `Preferred delivery: ${form.deliveryMode}`,
      form.message.trim() ? `Message: ${form.message.trim()}` : '',
    ].filter(Boolean).join('\n').slice(0, 2000);

    try {
      await addDoc(collection(db, 'trainingRequests'), {
        trainingId: course.id,
        trainingTitle: course.title,
        type: 'enquiry',
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        note,
        createdAt: serverTimestamp(),
      });
      setStatus({ type: 'success', text: 'Your enquiry has been sent to the SpenFel Academy team.' });
    } catch (error) {
      console.error('Failed to submit programme enquiry:', error);
      window.location.href = emailUrl();
      setStatus({ type: 'success', text: 'Your email application is opening so you can send this enquiry to SpenFel.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sds-training-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose(); }}>
      <section className="sds-training-dialog sds-skills-dialog" role="dialog" aria-modal="true" aria-labelledby="course-enquiry-title">
        <div className="sds-training-dialog__heading sds-skills-dialog__heading">
          <div>
            <p className="sds-eyebrow sds-eyebrow--skills">SPENFEL ACADEMY · PROGRAMME ENQUIRY</p>
            <h2 id="course-enquiry-title">Enquire about this programme</h2>
            <p className="sds-skills-dialog__prog">{course.title}</p>
          </div>
          <button type="button" className="sds-training-dialog__close" onClick={onClose} disabled={submitting} aria-label="Close dialogue"><X size={20} aria-hidden="true" /></button>
        </div>

        {status.type === 'success' ? (
          <div className="sds-course-enquiry-success" style={{ padding: '24px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#059669', marginBottom: '16px' }}><CheckCircle2 size={24} /><strong style={{ fontSize: '15px' }}>Enquiry received</strong></div>
            <p style={{ color: '#475569', fontSize: '14px', lineHeight: '1.6', marginBottom: '20px' }}>{status.text}</p>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="sds-button sds-button--stem" style={{ background: '#16a34a' }}><MessageCircle size={16} /> Continue on WhatsApp</a>
              <button type="button" className="sds-button sds-button--skills" onClick={onClose}>Close</button>
            </div>
          </div>
        ) : (
          <form className="sds-training-form" onSubmit={handleSubmit}>
            {status.type === 'error' && <div className="sds-training-form-error" role="alert"><AlertCircle size={16} />{status.text}</div>}
            <div className="sds-program-enquiry-summary"><strong>Programme:</strong> {course.title}</div>
            <label><span>Full name *</span><input name="name" autoComplete="name" maxLength={120} required value={form.name} onChange={handleChange} /></label>
            <div className="sds-program-enquiry-row">
              <label><span>Email address *</span><input name="email" type="email" autoComplete="email" maxLength={254} required value={form.email} onChange={handleChange} /></label>
              <label><span>Phone number *</span><input name="phone" type="tel" autoComplete="tel" maxLength={24} pattern="[0-9+(). -]{7,24}" required value={form.phone} onChange={handleChange} /></label>
            </div>
            <label><span>Organisation <small>Optional</small></span><input name="organization" autoComplete="organization" maxLength={140} value={form.organization} onChange={handleChange} /></label>
            <label><span>Preferred delivery</span><select name="deliveryMode" value={form.deliveryMode} onChange={handleChange}><option value="in_person">In person</option><option value="online">Online</option><option value="hybrid">Hybrid</option></select></label>
            <label><span>Message <small>Optional</small></span><textarea name="message" rows={3} maxLength={1600} value={form.message} onChange={handleChange} /></label>
            <div className="sds-training-form__actions">
              <button type="button" className="sds-button sds-button--skills-outline" onClick={onClose} disabled={submitting}>Cancel</button>
              <button type="submit" className="sds-button sds-button--skills" disabled={submitting}>{submitting ? <Loader2 className="sds-training-spin" size={16} /> : <Send size={15} />} Send enquiry</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
