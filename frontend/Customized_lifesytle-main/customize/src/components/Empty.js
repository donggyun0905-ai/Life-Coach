import Icon from './Icon';

function Empty({ icon = 'info', title, children, action }) {
  return (
    <div className="empty">
      <span className="empty-ic">
        <Icon name={icon} size={28} />
      </span>
      {title && <p className="empty-title">{title}</p>}
      {children && <p className="small">{children}</p>}
      {action}
    </div>
  );
}

export default Empty;
