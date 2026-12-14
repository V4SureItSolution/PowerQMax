from app import db
from datetime import datetime


class GSTSetting(db.Model):
    """Stores GST rate and registration status (changeable from GST Submission)."""
    __tablename__ = 'gst_settings'

    id             = db.Column(db.Integer, primary_key=True)
    gst_rate       = db.Column(db.Float, default=9.0)   # e.g. 9.0
    gst_registered = db.Column(db.Boolean, default=True)
    updated_at     = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'gstRate': float(self.gst_rate if self.gst_rate is not None else 9.0),
            'gstRegistered': True if self.gst_registered is None else bool(self.gst_registered),
        }


def ensure_gst_setting_schema(engine=None):
    try:
        from sqlalchemy import inspect, text
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        if 'gst_settings' not in inspector.get_table_names():
            GSTSetting.__table__.create(target_engine, checkfirst=True)
            with target_engine.connect() as conn:
                conn.execute(
                    GSTSetting.__table__.insert(),
                    [{'gst_rate': 9.0, 'gst_registered': True}]
                )
                conn.commit()
            print("Created gst_settings table with default 9% (GST registered)")
        else:
            cols = {c['name'] for c in inspector.get_columns('gst_settings')}
            if 'gst_registered' not in cols:
                with target_engine.connect() as conn:
                    conn.execute(text("ALTER TABLE gst_settings ADD COLUMN gst_registered BOOLEAN DEFAULT 1"))
                    conn.commit()
                print("Added gst_registered column to gst_settings")
    except Exception as e:
        print(f"Error in ensure_gst_setting_schema: {e}")
