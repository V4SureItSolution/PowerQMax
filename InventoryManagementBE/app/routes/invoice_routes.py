from flask import Blueprint, request, jsonify
from app import db
from app.models.invoice import Invoice, InvoiceItem
from app.models.product import Product
from datetime import datetime, timedelta
from sqlalchemy import func
import traceback

invoice_bp = Blueprint('invoice', __name__)

def generate_invoice_number():
    """Generate a unique invoice number in PQM-INV-XXXX format"""
    try:
        count = Invoice.query.count()
        seq = str(count + 1).zfill(4)
        num = f"PQM-INV-{seq}"
        while Invoice.query.filter_by(invoice_number=num).first():
            count += 1
            seq = str(count + 1).zfill(4)
            num = f"PQM-INV-{seq}"
        return num
    except Exception as e:
        print(f"Error generating invoice number: {str(e)}")
        # Fallback: use timestamp
        return f"PQM-INV-{datetime.now().strftime('%Y%m%d%H%M%S')}"

@invoice_bp.route('/invoice', methods=['GET'])
def get_invoices():
    """Get all invoices with pagination and filters"""
    try:
        # Pagination parameters
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 10, type=int)
        
        # Filter parameters
        customer_name = request.args.get('customer_name')
        status = request.args.get('status')
        payment_status = request.args.get('payment_status')
        from_date = request.args.get('from_date')
        to_date = request.args.get('to_date')
        
        # Build query
        query = Invoice.query
        
        if customer_name:
            query = query.filter(Invoice.customer_name.ilike(f'%{customer_name}%'))
        
        if status:
            query = query.filter(Invoice.status == status)
        
        if payment_status:
            query = query.filter(Invoice.payment_status == payment_status)
        
        if from_date:
            try:
                from_date_obj = datetime.strptime(from_date, '%Y-%m-%d').date()
                query = query.filter(Invoice.invoice_date >= from_date_obj)
            except ValueError:
                pass
        
        if to_date:
            try:
                to_date_obj = datetime.strptime(to_date, '%Y-%m-%d').date()
                query = query.filter(Invoice.invoice_date <= to_date_obj)
            except ValueError:
                pass
        
        # Order by latest first
        query = query.order_by(Invoice.created_at.desc())
        
        # Paginate
        paginated = query.paginate(page=page, per_page=per_page, error_out=False)
        
        # Convert to dict with proper error handling
        items = []
        for invoice in paginated.items:
            try:
                items.append(invoice.to_dict())
            except Exception as e:
                print(f"Error converting invoice {invoice.id} to dict: {str(e)}")
                # Add a basic representation if conversion fails
                items.append({
                    'id': invoice.id,
                    'invoice_number': invoice.invoice_number,
                    'customer_name': invoice.customer_name,
                    'error': 'Error loading full details'
                })
        
        return jsonify({
            'success': True,
            'items': items,
            'total': paginated.total,
            'page': page,
            'per_page': per_page,
            'pages': paginated.pages
        }), 200
        
    except Exception as e:
        print(f"Error in get_invoices: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/<int:id>', methods=['GET'])
def get_invoice(id):
    """Get single invoice by ID"""
    try:
        invoice = Invoice.query.get(id)
        if not invoice:
            return jsonify({
                'success': False,
                'error': 'Invoice not found'
            }), 404
        
        try:
            invoice_dict = invoice.to_dict()
        except Exception as e:
            print(f"Error converting invoice to dict: {str(e)}")
            return jsonify({
                'success': False,
                'error': 'Error loading invoice details'
            }), 500
        
        return jsonify({
            'success': True,
            'invoice': invoice_dict
        }), 200
        
    except Exception as e:
        print(f"Error in get_invoice: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice', methods=['POST', 'OPTIONS'])
def create_invoice():
    """Create new invoice"""
    # Handle preflight OPTIONS request
    if request.method == 'OPTIONS':
        return '', 200
        
    try:
        data = request.json
        print("Received invoice data:", data)
        
        # Validate required fields
        if not data.get('customerName'):
            return jsonify({
                'success': False,
                'error': 'Customer name is required'
            }), 400
        
        if not data.get('customerPhone'):
            return jsonify({
                'success': False,
                'error': 'Customer phone is required'
            }), 400
        
        if not data.get('items') or len(data['items']) == 0:
            return jsonify({
                'success': False,
                'error': 'At least one item is required'
            }), 400
        
        # Parse dates with error handling
        try:
            invoice_date = datetime.strptime(
                data.get('invoiceDate', datetime.now().strftime('%Y-%m-%d')), 
                '%Y-%m-%d'
            ).date()
        except (ValueError, TypeError):
            invoice_date = datetime.now().date()
        
        try:
            due_date = datetime.strptime(
                data.get('dueDate', (datetime.now() + timedelta(days=30)).strftime('%Y-%m-%d')), 
                '%Y-%m-%d'
            ).date()
        except (ValueError, TypeError):
            due_date = (datetime.now() + timedelta(days=30)).date()
        
        # Check if it's inter-state transaction
        is_inter_state = data.get('isInterState', False)
        
        # Create invoice
        invoice = Invoice(
            # pyrefly: ignore[unexpected-keyword]
            invoice_number=generate_invoice_number(),
            customer_name=str(data.get('customerName') or '').strip(),
            customer_phone=str(data.get('customerPhone') or '').strip(),
            customer_email=str(data.get('customerEmail') or '').strip(),
            customer_address=str(data.get('customerAddress') or '').strip(),
            customer_gstin=str(data.get('customerGstin') or '').strip().upper(),
            attn=str(data.get('attn') or '').strip(),
            your_po_no=str(data.get('yourPoNo') or data.get('your_po_no') or '').strip(),
            our_do_no=str(data.get('ourDoNo') or data.get('our_do_no') or '').strip(),
            bank_name=str(data.get('bankName') or data.get('bank_name') or 'Oversea-Chinese Banking Corporation Limited (OCBC)').strip(),
            account_no=str(data.get('accountNo') or data.get('account_no') or '702-421991-001').strip(),
            bank_code=str(data.get('bankCode') or data.get('bank_code') or '7339').strip(),
            account_name=str(data.get('accountName') or data.get('account_name') or 'PowerQ Max Engineering Pte Ltd').strip(),
            paynow_uen=str(data.get('paynowUen') or data.get('paynow_uen') or '202649167W').strip(),
            branch_code=str(data.get('branchCode') or data.get('branch_code') or '702').strip(),
            swift_code=str(data.get('swiftCode') or data.get('swift_code') or 'OCBCSGSG').strip(),
            bank_address=str(data.get('bankAddress') or data.get('bank_address') or 'OCBC Bank\n65 Chulia Street,\nOCBC Centre,\nSingapore 049513').strip(),
            intermediary_bank=str(data.get('intermediaryBank') or data.get('intermediary_bank') or 'JP Morgan Chase Bank, New York, USA (for Telegraphic Transfer in USD)').strip(),
            intermediary_swift_code=str(data.get('intermediarySwiftCode') or data.get('intermediary_swift_code') or 'CHASUS33').strip(),
            invoice_date=invoice_date,
            due_date=due_date,
            discount_type=data.get('discountType', 'fixed'),
            discount_rate=float(data.get('discountRate', 0)),
            payment_method=data.get('paymentMethod', 'cash'),
            payment_status=data.get('paymentStatus', 'unpaid'),
            notes=data.get('notes', ''),
            terms=data.get('terms', ''),
            status=data.get('status', 'pending')
        )
        
        db.session.add(invoice)
        db.session.flush()  # Get invoice ID
        
        # Add items
        for item_data in data['items']:
            prod_id = item_data.get('productId') or item_data.get('product_id')
            product = Product.query.get(prod_id) if prod_id else None

            prod_name = (item_data.get('productName') or item_data.get('name') or (product.name if product else '')).strip()
            if not prod_name:
                db.session.rollback()
                return jsonify({
                    'success': False,
                    'error': 'Product or Item Name is required for each item'
                }), 400

            # Parse quantity and price
            try:
                quantity = int(item_data.get('quantity', 1))
                default_price = product.sell_price if (product and product.sell_price) else 0
                price = float(item_data.get('price', default_price))
            except (ValueError, TypeError) as e:
                db.session.rollback()
                return jsonify({
                    'success': False,
                    'error': f'Invalid quantity or price format: {str(e)}'
                }), 400

            # Check and update stock if product is linked
            if product and product.quantity is not None:
                if product.quantity < quantity:
                    db.session.rollback()
                    return jsonify({
                        'success': False,
                        'error': f"Insufficient stock for {product.name}. Available: {product.quantity}"
                    }), 400
                product.quantity -= quantity
                if hasattr(product, 'calculate_values'):
                    product.calculate_values()

            # Create invoice item
            item = InvoiceItem(
                invoice_id=invoice.id,
                product_id=product.id if product else None,
                product_name=prod_name,
                product_model=item_data.get('model', '') or (product.model if product else ''),
                hsn_code=item_data.get('hsnCode', ''),
                unit=item_data.get('unit', 'nos') or 'nos',
                price=price,
                quantity=quantity,
                gst_rate=float(item_data.get('gst', 0) or 0)
            )

            # Calculate tax amounts
            item.calculate_totals(is_inter_state)
            db.session.add(item)
            invoice.items.append(item)
            
            db.session.add(item)
        
        # Calculate invoice totals
        invoice.calculate_totals()
        
        # If payment is marked as paid, set payment date
        if invoice.payment_status == 'paid':
            invoice.payment_date = datetime.now()
        
        db.session.commit()
        
        # Fetch the created invoice with items
        created_invoice = Invoice.query.get(invoice.id)
        
        try:
            invoice_dict = created_invoice.to_dict()
        except Exception as e:
            print(f"Error converting created invoice to dict: {str(e)}")
            invoice_dict = {
                'id': created_invoice.id,
                'invoice_number': created_invoice.invoice_number,
                'customer_name': created_invoice.customer_name
            }
        
        return jsonify({
            'success': True,
            'message': 'Invoice created successfully',
            'invoice': invoice_dict,
            'invoiceNumber': invoice.invoice_number
        }), 201
        
    except Exception as e:
        db.session.rollback()
        print(f"ERROR creating invoice: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/<int:id>', methods=['PUT'])
def update_invoice(id):
    """Update existing invoice"""
    try:
        invoice = Invoice.query.get(id)
        if not invoice:
            return jsonify({
                'success': False,
                'error': 'Invoice not found'
            }), 404
        
        data = request.json
        print(f"Updating invoice {id} with data:", data)
        
        # Check if status allows updates
        if invoice.status in ['cancelled']:
            return jsonify({
                'success': False,
                'error': f'Cannot update invoice with status: {invoice.status}'
            }), 400
        
        # Update customer details
        if 'customerName' in data:
            invoice.customer_name = data['customerName'].strip()
        if 'customerPhone' in data:
            invoice.customer_phone = data['customerPhone'].strip()
        if 'customerEmail' in data:
            invoice.customer_email = data['customerEmail'].strip()
        if 'customerAddress' in data:
            invoice.customer_address = data['customerAddress'].strip()
        if 'customerGstin' in data:
            invoice.customer_gstin = data['customerGstin'].strip().upper()
        if 'attn' in data:
            invoice.attn = data['attn'].strip()
        if 'yourPoNo' in data or 'your_po_no' in data:
            invoice.your_po_no = str(data.get('yourPoNo') or data.get('your_po_no') or '').strip()
        if 'ourDoNo' in data or 'our_do_no' in data:
            invoice.our_do_no = str(data.get('ourDoNo') or data.get('our_do_no') or '').strip()
        if 'bankName' in data or 'bank_name' in data:
            invoice.bank_name = str(data.get('bankName') or data.get('bank_name') or '').strip()
        if 'accountNo' in data or 'account_no' in data:
            invoice.account_no = str(data.get('accountNo') or data.get('account_no') or '').strip()
        if 'bankCode' in data or 'bank_code' in data:
            invoice.bank_code = str(data.get('bankCode') or data.get('bank_code') or '7339').strip()
        if 'accountName' in data or 'account_name' in data:
            invoice.account_name = str(data.get('accountName') or data.get('account_name') or 'PowerQ Max Engineering Pte Ltd').strip()
        if 'paynowUen' in data or 'paynow_uen' in data:
            invoice.paynow_uen = str(data.get('paynowUen') or data.get('paynow_uen') or '202649167W').strip()
        if 'branchCode' in data or 'branch_code' in data:
            invoice.branch_code = str(data.get('branchCode') or data.get('branch_code') or 'First 3 digits of your account number').strip()
        if 'swiftCode' in data or 'swift_code' in data:
            invoice.swift_code = str(data.get('swiftCode') or data.get('swift_code') or 'OCBCSGSG').strip()
        if 'bankAddress' in data or 'bank_address' in data:
            invoice.bank_address = str(data.get('bankAddress') or data.get('bank_address') or 'OCBC Bank\n65 Chulia Street,\nOCBC Centre,\nSingapore 049513').strip()
        if 'intermediaryBank' in data or 'intermediary_bank' in data:
            invoice.intermediary_bank = str(data.get('intermediaryBank') or data.get('intermediary_bank') or 'JP Morgan Chase Bank, New York, USA (for Telegraphic Transfer in USD)').strip()
        if 'intermediarySwiftCode' in data or 'intermediary_swift_code' in data:
            invoice.intermediary_swift_code = str(data.get('intermediarySwiftCode') or data.get('intermediary_swift_code') or 'CHASUS33').strip()
        
        # Update dates with error handling
        if 'invoiceDate' in data:
            try:
                invoice.invoice_date = datetime.strptime(data['invoiceDate'], '%Y-%m-%d').date()
            except (ValueError, TypeError):
                pass
        
        if 'dueDate' in data:
            try:
                invoice.due_date = datetime.strptime(data['dueDate'], '%Y-%m-%d').date()
            except (ValueError, TypeError):
                pass
        
        # Update discount
        if 'discountType' in data:
            invoice.discount_type = data['discountType']
        if 'discountRate' in data:
            try:
                invoice.discount_rate = float(data['discountRate'])
            except (ValueError, TypeError):
                pass
        
        # Update payment
        if 'paymentMethod' in data:
            invoice.payment_method = data['paymentMethod']
        if 'paymentStatus' in data:
            old_status = invoice.payment_status
            invoice.payment_status = data['paymentStatus']
            if old_status != 'paid' and invoice.payment_status == 'paid':
                invoice.payment_date = datetime.now()
        
        # Update status
        if 'status' in data:
            invoice.status = data['status']
        
        # Update notes
        if 'notes' in data:
            invoice.notes = data['notes']
        if 'terms' in data:
            invoice.terms = data['terms']
        
        # Update items if provided
        if 'items' in data and len(data['items']) > 0:
            # Check if items can be updated
            if invoice.status in ['cancelled']:
                return jsonify({
                    'success': False,
                    'error': f'Cannot update items for invoice with status: {invoice.status}'
                }), 400
            
            # Check if it's inter-state transaction
            is_inter_state = data.get('isInterState', False)
            
            # Restore stock for existing items if they were tracked products
            for item in list(invoice.items):
                if item.product_id:
                    product = Product.query.get(item.product_id)
                    if product and product.quantity is not None:
                        product.quantity += item.quantity
                        if hasattr(product, 'calculate_values'):
                            product.calculate_values()
                db.session.delete(item)
            
            db.session.flush()
            invoice.items = []
            
            # Add new items
            for item_data in data['items']:
                prod_id = item_data.get('productId') or item_data.get('product_id')
                product = Product.query.get(prod_id) if prod_id else None

                prod_name = (item_data.get('productName') or item_data.get('name') or (product.name if product else '')).strip()
                if not prod_name:
                    db.session.rollback()
                    return jsonify({
                        'success': False,
                        'error': 'Product or Item Name is required for each item'
                    }), 400

                try:
                    quantity = int(item_data.get('quantity', 1))
                    default_price = product.sell_price if (product and product.sell_price) else 0
                    price = float(item_data.get('price', default_price))
                except (ValueError, TypeError):
                    db.session.rollback()
                    return jsonify({
                        'success': False,
                        'error': 'Invalid quantity or price format'
                    }), 400

                if product and product.quantity is not None:
                    if product.quantity < quantity:
                        db.session.rollback()
                        return jsonify({
                            'success': False,
                            'error': f"Insufficient stock for {product.name}. Available: {product.quantity}"
                        }), 400
                    product.quantity -= quantity
                    if hasattr(product, 'calculate_values'):
                        product.calculate_values()

                item = InvoiceItem(
                    invoice_id=invoice.id,
                    product_id=product.id if product else None,
                    product_name=prod_name,
                    product_model=item_data.get('model', '') or (product.model if product else ''),
                    hsn_code=item_data.get('hsnCode', ''),
                    unit=item_data.get('unit', 'nos') or 'nos',
                    price=price,
                    quantity=quantity,
                    gst_rate=float(item_data.get('gst', 0) or 0)
                )

                item.calculate_totals(is_inter_state)
                db.session.add(item)
                invoice.items.append(item)
        
        # Recalculate totals
        invoice.calculate_totals()
        
        db.session.commit()
        
        # Fetch updated invoice
        updated_invoice = Invoice.query.get(id)
        
        try:
            invoice_dict = updated_invoice.to_dict()
        except Exception as e:
            print(f"Error converting updated invoice to dict: {str(e)}")
            invoice_dict = {
                'id': updated_invoice.id,
                'invoice_number': updated_invoice.invoice_number,
                'customer_name': updated_invoice.customer_name
            }
        
        return jsonify({
            'success': True,
            'message': 'Invoice updated successfully',
            'invoice': invoice_dict
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"ERROR updating invoice: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/<int:id>', methods=['DELETE'])
@invoice_bp.route('/invoices/<int:id>', methods=['DELETE'])
def delete_invoice(id):
    """Delete invoice and restore product quantities"""
    try:
        invoice = Invoice.query.get(id)
        if not invoice:
            return jsonify({
                'success': False,
                'error': 'Invoice not found'
            }), 404
        
        # Restore stock if items were linked to inventory products
        for item in invoice.items:
            if item.product_id:
                product = Product.query.get(item.product_id)
                if product:
                    product.quantity = (product.quantity or 0) + (item.quantity or 0)
                    if hasattr(product, 'calculate_values'):
                        product.calculate_values()
        
        # Delete invoice (cascade will delete items)
        db.session.delete(invoice)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Invoice deleted successfully'
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"ERROR deleting invoice: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/<int:id>/payment', methods=['PATCH'])
def update_payment_status(id):
    """Update payment status"""
    try:
        invoice = Invoice.query.get(id)
        if not invoice:
            return jsonify({
                'success': False,
                'error': 'Invoice not found'
            }), 404
        
        data = request.json
        payment_status = data.get('paymentStatus')
        payment_method = data.get('paymentMethod')
        
        if payment_status:
            old_status = invoice.payment_status
            invoice.payment_status = payment_status
            if old_status != 'paid' and payment_status == 'paid':
                invoice.payment_date = datetime.now()
        
        if payment_method:
            invoice.payment_method = payment_method
        
        db.session.commit()
        
        try:
            invoice_dict = invoice.to_dict()
        except Exception as e:
            print(f"Error converting invoice to dict: {str(e)}")
            invoice_dict = {
                'id': invoice.id,
                'invoice_number': invoice.invoice_number,
                'payment_status': invoice.payment_status
            }
        
        return jsonify({
            'success': True,
            'message': 'Payment status updated successfully',
            'invoice': invoice_dict
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"ERROR updating payment status: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/<int:id>/status', methods=['PATCH'])
def update_invoice_status(id):
    """Update invoice status"""
    try:
        invoice = Invoice.query.get(id)
        if not invoice:
            return jsonify({
                'success': False,
                'error': 'Invoice not found'
            }), 404
        
        data = request.json
        status = data.get('status')
        
        if status:
            invoice.status = status
        
        db.session.commit()
        
        try:
            invoice_dict = invoice.to_dict()
        except Exception as e:
            print(f"Error converting invoice to dict: {str(e)}")
            invoice_dict = {
                'id': invoice.id,
                'invoice_number': invoice.invoice_number,
                'status': invoice.status
            }
        
        return jsonify({
            'success': True,
            'message': 'Invoice status updated successfully',
            'invoice': invoice_dict
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"ERROR updating invoice status: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/stats/dashboard', methods=['GET'])
def get_dashboard_stats():
    """Get comprehensive sales & invoice dashboard statistics (synced across Invoices & Service Bills)"""
    try:
        from app.models.billing import Bill

        today = datetime.now().date()
        start_of_week = today - timedelta(days=today.weekday())
        start_of_month = today.replace(day=1)

        def _parse_iso_date(raw):
            val = str(raw or '').strip()
            if not val:
                return None
            try:
                return datetime.strptime(val[:10], '%Y-%m-%d').date()
            except Exception:
                return None

        rev_date_from = _parse_iso_date(request.args.get('date_from'))
        rev_date_to = _parse_iso_date(request.args.get('date_to'))
        if rev_date_from and rev_date_to and rev_date_from > rev_date_to:
            rev_date_from, rev_date_to = rev_date_to, rev_date_from
        has_rev_filter = bool(rev_date_from or rev_date_to)

        def _in_rev_range(dt_val):
            if not has_rev_filter:
                return True
            if dt_val is None:
                return False
            if rev_date_from and dt_val < rev_date_from:
                return False
            if rev_date_to and dt_val > rev_date_to:
                return False
            return True

        def _norm_method(raw):
            val = str(raw or 'cash').strip().lower().replace('-', '_').replace(' ', '_')
            if 'paynow' in val or val == 'pay_now':
                return 'paynow'
            if 'bank' in val or 'transfer' in val or 'giro' in val:
                return 'bank_transfer'
            if 'cash' in val:
                return 'cash'
            return val or 'cash'

        today_count = 0
        today_sales = 0.0
        week_count = 0
        week_sales = 0.0
        month_count = 0
        month_sales = 0.0
        pending_count = 0
        pending_total = 0.0
        overdue_count = 0
        overdue_total = 0.0
        total_revenue = 0.0
        revenue_count = 0

        pm_totals = {
            'cash': {'method': 'cash', 'count': 0, 'total': 0.0},
            'paynow': {'method': 'paynow', 'count': 0, 'total': 0.0},
            'bank_transfer': {'method': 'bank_transfer', 'count': 0, 'total': 0.0},
        }

        invoices = Invoice.query.filter(Invoice.status != 'cancelled').all()
        for inv in invoices:
            amt = float(inv.total or 0)
            eff_date = inv.invoice_date or (inv.created_at.date() if inv.created_at else today)
            rev_date = (inv.payment_date.date() if inv.payment_date else None) or eff_date
            if eff_date == today:
                today_count += 1
                today_sales += amt
            if start_of_week <= eff_date <= today or eff_date.isocalendar()[:2] == today.isocalendar()[:2]:
                week_count += 1
                week_sales += amt
            if eff_date.year == today.year and eff_date.month == today.month:
                month_count += 1
                month_sales += amt

            p_status = str(inv.payment_status or 'unpaid').strip().lower()
            if p_status == 'paid':
                if _in_rev_range(rev_date):
                    total_revenue += amt
                    revenue_count += 1
                    m_key = _norm_method(inv.payment_method)
                    if m_key not in pm_totals:
                        pm_totals[m_key] = {'method': m_key, 'count': 0, 'total': 0.0}
                    pm_totals[m_key]['count'] += 1
                    pm_totals[m_key]['total'] += amt
            else:
                pending_count += 1
                pending_total += amt
                if inv.due_date and inv.due_date < today:
                    overdue_count += 1
                    overdue_total += amt

        bills = Bill.query.all()
        for b in bills:
            amt = float(b.total or 0)
            eff_date = b.created_at.date() if b.created_at else today
            if eff_date == today:
                today_count += 1
                today_sales += amt
            if start_of_week <= eff_date <= today or (eff_date.isocalendar()[:2] == today.isocalendar()[:2]):
                week_count += 1
                week_sales += amt
            if eff_date.year == today.year and eff_date.month == today.month:
                month_count += 1
                month_sales += amt

            p_status = str(b.payment_status or 'pending').strip().lower()
            paid_amt = float(b.paid_amount or 0)
            collected = amt if p_status == 'paid' else (paid_amt if paid_amt > 0 else 0.0)
            if collected > 0 and _in_rev_range(eff_date):
                total_revenue += collected
                revenue_count += 1
                m_key = _norm_method(b.payment_method)
                if m_key not in pm_totals:
                    pm_totals[m_key] = {'method': m_key, 'count': 0, 'total': 0.0}
                pm_totals[m_key]['count'] += 1
                pm_totals[m_key]['total'] += collected

        today_avg = (today_sales / today_count) if today_count > 0 else 0.0

        payment_methods_list = [
            {
                'method': v['method'],
                'count': v['count'],
                'total': round(v['total'], 2),
            }
            for v in pm_totals.values()
        ]

        return jsonify({
            'success': True,
            'filteredByDate': has_rev_filter,
            'revenueDateFrom': rev_date_from.isoformat() if rev_date_from else None,
            'revenueDateTo': rev_date_to.isoformat() if rev_date_to else None,
            'revenueCount': revenue_count,
            'today': {
                'bills': today_count,
                'sales': round(today_sales, 2),
                'average': round(today_avg, 2),
            },
            'thisWeek': {
                'bills': week_count,
                'sales': round(week_sales, 2),
            },
            'thisMonth': {
                'bills': month_count,
                'sales': round(month_sales, 2),
            },
            'totalRevenue': round(total_revenue, 2),
            'paymentMethods': payment_methods_list,
            'stats': {
                'todaySales': round(today_sales, 2),
                'monthSales': round(month_sales, 2),
                'pendingInvoices': {
                    'count': pending_count,
                    'total': round(pending_total, 2),
                },
                'overdueInvoices': {
                    'count': overdue_count,
                    'total': round(overdue_total, 2),
                },
                'totalInvoices': len(invoices),
            },
        }), 200

    except Exception as e:
        print(f"ERROR getting dashboard stats: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/number/generate', methods=['GET'])
def generate_number():
    """Generate a new invoice number"""
    try:
        invoice_number = generate_invoice_number()
        return jsonify({
            'success': True,
            'invoiceNumber': invoice_number
        }), 200
    except Exception as e:
        print(f"ERROR generating invoice number: {str(e)}")
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/<int:id>/send-email', methods=['POST'])
def send_invoice_email(id):
    """Send invoice via email"""
    try:
        invoice = Invoice.query.get(id)
        if not invoice:
            return jsonify({
                'success': False,
                'error': 'Invoice not found'
            }), 404
        
        if not invoice.customer_email:
            return jsonify({
                'success': False,
                'error': 'Customer email not available'
            }), 400
        
        # TODO: Implement email sending functionality
        # This would typically use Flask-Mail or similar
        
        return jsonify({
            'success': True,
            'message': 'Invoice email sent successfully'
        }), 200
        
    except Exception as e:
        print(f"ERROR sending invoice email: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

@invoice_bp.route('/invoice/filters/options', methods=['GET'])
def get_filter_options():
    """Get available filter options for dropdowns"""
    try:
        # Get unique status values
        statuses = db.session.query(Invoice.status).distinct().all()
        status_list = [s[0] for s in statuses if s[0]]
        
        # Get unique payment status values
        payment_statuses = db.session.query(Invoice.payment_status).distinct().all()
        payment_status_list = [ps[0] for ps in payment_statuses if ps[0]]
        
        # Get unique payment methods
        payment_methods = db.session.query(Invoice.payment_method).distinct().all()
        payment_method_list = [pm[0] for pm in payment_methods if pm[0]]
        
        return jsonify({
            'success': True,
            'filters': {
                'statuses': status_list,
                'paymentStatuses': payment_status_list,
                'paymentMethods': payment_method_list
            }
        }), 200
        
    except Exception as e:
        print(f"ERROR getting filter options: {str(e)}")
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500